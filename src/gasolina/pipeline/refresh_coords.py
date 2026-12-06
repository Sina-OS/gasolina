"""
Official Seed Sync & Coordinate Maintenance CLI (`python -m gasolina.pipeline.refresh_coords`).

1. Primary authoritative source: downloads the Official Government CRE/CNE station registry
   (`https://publicacionexterna.azurewebsites.net/publicaciones/places`, Acuerdo A/041/2018),
   updating and inserting all ~15,000 government-declared permit coordinates (`PL/...` and
   `CNE/PL/...`) into `datos/seeds/ubicaciones_gasolineras.parquet`.
2. Spatial hygiene: scrubs misassigned `(estado, municipio)` labels (>120 km from municipal
   median) inherited from legacy scrapes, and backfills verified `(estado, municipio)` labels
   from generated CNE static JSON files when available.
3. Fallback geocoding: for any active CNE permit whose `<location>` is still blank in the
   official XML, attempts `scrape_municipio()` and polite Nominatim geocoding.
"""
from __future__ import annotations

import argparse
import json
import logging
import time
from pathlib import Path
from typing import Any

import pyarrow as pa
import pyarrow.parquet as pq

from gasolina.config.paths import PUBLIC_DATA, UBICACIONES_GASOLINERAS_PARQUET_PATH
from gasolina.pipeline.seeds import filtrar_puntos_coherentes_municipio
from gasolina.scraping.cre_gasolina import (
    es_coordenada_valida_mx,
    fetch_official_places_coords,
    geocode_address_nominatim,
    normalizar_permiso,
    scrape_municipio,
)

log = logging.getLogger(__name__)


def refrescar_coordenadas_faltantes(
    data_dir: Path = PUBLIC_DATA,
    parquet_path: Path = UBICACIONES_GASOLINERAS_PARQUET_PATH,
    usar_xml_oficial: bool = True,
    usar_nominatim: bool = True,
    max_municipios: int = 40,
) -> dict[str, int]:
    tabla = pq.read_table(parquet_path)
    actuales: dict[str, dict[str, Any]] = {}

    for r in tabla.to_pylist():
        num = normalizar_permiso(r.get("numero"))
        lat = r.get("latitud")
        lng = r.get("longitud")
        if num and es_coordenada_valida_mx(lat, lng):
            actuales[num] = {
                "numero": num,
                "estado": str(r.get("estado") or "").strip().lower(),
                "municipio": str(r.get("municipio") or "").strip().lower(),
                "latitud": round(float(lat), 6),
                "longitud": round(float(lng), 6),
            }

    conteo_inicial = len(actuales)
    actualizados_xml = 0
    nuevos_xml = 0

    # 1. Sync from Official Government CRE/CNE XML registry
    if usar_xml_oficial:
        try:
            oficiales = fetch_official_places_coords()
        except Exception as exc:  # noqa: BLE001
            log.warning(
                "Official XML registry temporarily unavailable (%s); continuing with Parquet seed.",
                exc,
            )
            oficiales = {}
        for num, coords in oficiales.items():
            if num in actuales:
                if (
                    actuales[num]["latitud"] != coords["latitud"]
                    or actuales[num]["longitud"] != coords["longitud"]
                ):
                    actuales[num]["latitud"] = coords["latitud"]
                    actuales[num]["longitud"] = coords["longitud"]
                    actualizados_xml += 1
            else:
                actuales[num] = {
                    "numero": num,
                    "estado": "",
                    "municipio": "",
                    "latitud": coords["latitud"],
                    "longitud": coords["longitud"],
                }
                nuevos_xml += 1

    # 2. Enrich `(estado, municipio)` from CNE static JSONs & collect any still-unmapped permits
    faltantes_por_mun: dict[tuple[str, str], list[dict[str, Any]]] = {}
    raiz = data_dir / "gasolina"
    if raiz.is_dir():
        for archivo in sorted(raiz.rglob("*.json")):
            try:
                payload = json.loads(archivo.read_text(encoding="utf-8"))
            except Exception as exc:  # noqa: BLE001
                log.debug("Skipping unreadable JSON %s: %s", archivo, exc)
                continue
            est = str(payload.get("estado") or "").strip().lower()
            mun = str(payload.get("municipio") or "").strip().lower()
            if not est or not mun:
                continue
            for item in payload.get("datos") or []:
                num = normalizar_permiso(item.get("numero"))
                if not num:
                    continue
                if num in actuales:
                    # CNE is the authoritative source for which municipality a permit belongs to
                    actuales[num]["estado"] = est
                    actuales[num]["municipio"] = mun
                else:
                    faltantes_por_mun.setdefault((est, mun), []).append(item)

    # 3. Scrub misassigned legacy `(estado, municipio)` labels (>120 km from municipal median)
    por_mun: dict[tuple[str, str], list[tuple[str, float, float]]] = {}
    for num, r in actuales.items():
        if r["estado"] and r["municipio"]:
            por_mun.setdefault((r["estado"], r["municipio"]), []).append(
                (num, r["latitud"], r["longitud"])
            )

    etiquetas_limpiadas = 0
    por_mun_limpio: dict[tuple[str, str], list[tuple[str, float, float]]] = {}
    for key_mun, pts in por_mun.items():
        coherentes = filtrar_puntos_coherentes_municipio(pts)
        por_mun_limpio[key_mun] = [p for p in pts if p[0] in coherentes]
        for num, _, _ in pts:
            if num not in coherentes:
                actuales[num]["estado"] = ""
                actuales[num]["municipio"] = ""
                etiquetas_limpiadas += 1

    def _es_coherente_con_municipio(est: str, mun: str, num: str, lat: float, lng: float) -> bool:
        existentes = por_mun_limpio.get((est, mun), [])
        if len(existentes) < 2:
            return True
        coherentes = filtrar_puntos_coherentes_municipio([*existentes, (num, lat, lng)])
        return num in coherentes

    # 4. Secondary fallback for permits STILL missing coordinates (guarded by spatial coherence)
    nuevos_fallback = 0
    municipios_visitados = 0
    for (est, mun), pendientes in list(faltantes_por_mun.items())[:max_municipios]:
        municipios_visitados += 1
        scrapeados = {r["numero"]: r for r in scrape_municipio(est, mun, delay=0.8)}
        for r in scrapeados.values():
            num = normalizar_permiso(r["numero"])
            lat, lng = r["latitud"], r["longitud"]
            if (
                num
                and num not in actuales
                and es_coordenada_valida_mx(lat, lng)
                and _es_coherente_con_municipio(est, mun, num, float(lat), float(lng))
            ):
                actuales[num] = {
                    "numero": num,
                    "estado": est,
                    "municipio": mun,
                    "latitud": float(lat),
                    "longitud": float(lng),
                }
                por_mun_limpio.setdefault((est, mun), []).append((num, float(lat), float(lng)))
                nuevos_fallback += 1

        if usar_nominatim:
            for item in pendientes:
                num = normalizar_permiso(item.get("numero"))
                if not num or num in actuales:
                    continue
                direccion = str(item.get("direccion") or "").strip()
                if not direccion:
                    continue
                coords = geocode_address_nominatim(direccion, mun, est)
                time.sleep(1.1)
                if coords and _es_coherente_con_municipio(est, mun, num, coords[0], coords[1]):
                    actuales[num] = {
                        "numero": num,
                        "estado": est,
                        "municipio": mun,
                        "latitud": coords[0],
                        "longitud": coords[1],
                    }
                    por_mun_limpio.setdefault((est, mun), []).append((num, coords[0], coords[1]))
                    nuevos_fallback += 1

    if nuevos_xml > 0 or actualizados_xml > 0 or etiquetas_limpiadas > 0 or nuevos_fallback > 0:
        filas_ordenadas = sorted(actuales.values(), key=lambda x: x["numero"])
        pq.write_table(
            pa.Table.from_pylist(filas_ordenadas, schema=tabla.schema),
            parquet_path,
            compression="zstd",
        )
        log.info(
            "Saved %s: total=%d (was %d), +xml=%d, updated_xml=%d, cleaned_labels=%d, +fallback=%d",
            parquet_path,
            len(actuales),
            conteo_inicial,
            nuevos_xml,
            actualizados_xml,
            etiquetas_limpiadas,
            nuevos_fallback,
        )

    return {
        "total_anterior": conteo_inicial,
        "nuevos_xml_oficial": nuevos_xml,
        "actualizados_xml_oficial": actualizados_xml,
        "etiquetas_municipales_corruptas_limpiadas": etiquetas_limpiadas,
        "nuevos_fallback": nuevos_fallback,
        "total_semilla": len(actuales),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Sync official CRE/CNE permit coordinates and geocode unmapped stations."
    )
    parser.add_argument("--data-dir", type=Path, default=PUBLIC_DATA)
    parser.add_argument("--no-official-xml", action="store_true")
    parser.add_argument("--no-nominatim", action="store_true")
    parser.add_argument("--max-municipios", type=int, default=40)
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s | %(levelname)-7s | %(message)s",
    )
    res = refrescar_coordenadas_faltantes(
        data_dir=args.data_dir,
        usar_xml_oficial=not args.no_official_xml,
        usar_nominatim=not args.no_nominatim,
        max_municipios=args.max_municipios,
    )
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
