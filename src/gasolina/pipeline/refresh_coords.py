"""
Coordinate Maintenance CLI (`python -m gasolina.pipeline.refresh_coords`).

Detects active CRE permits in generated static JSON files missing `latitud`/`longitud`,
scrapes station coordinates via `scrape_municipio()` with optional Nominatim fallback,
validates Mexico geographic bounds, and updates `ubicaciones_gasolineras.parquet`.
"""
from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path
import time
from typing import Any

import pyarrow as pa
import pyarrow.parquet as pq

from gasolina.config.paths import PUBLIC_DATA, UBICACIONES_GASOLINERAS_PARQUET_PATH
from gasolina.scraping.cre_gasolina import (
    es_coordenada_valida_mx,
    geocode_address_nominatim,
    scrape_municipio,
)

log = logging.getLogger(__name__)


def refrescar_coordenadas_faltantes(
    data_dir: Path = PUBLIC_DATA,
    parquet_path: Path = UBICACIONES_GASOLINERAS_PARQUET_PATH,
    usar_nominatim: bool = True,
    max_municipios: int = 40,
) -> dict[str, int]:
    tabla = pq.read_table(parquet_path)
    actuales: dict[str, dict[str, Any]] = {
        str(r["numero"]).strip(): {
            "numero": str(r["numero"]).strip(),
            "estado": str(r["estado"]).strip().lower(),
            "municipio": str(r["municipio"]).strip().lower(),
            "latitud": float(r["latitud"]),
            "longitud": float(r["longitud"]),
        }
        for r in tabla.to_pylist()
        if es_coordenada_valida_mx(r.get("latitud"), r.get("longitud"))
    }

    faltantes_por_mun: dict[tuple[str, str], list[dict[str, Any]]] = {}
    raiz = data_dir / "gasolina"
    if raiz.is_dir():
        for archivo in sorted(raiz.rglob("*.json")):
            try:
                payload = json.loads(archivo.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                continue
            est = str(payload.get("estado") or "").strip().lower()
            mun = str(payload.get("municipio") or "").strip().lower()
            for item in payload.get("datos") or []:
                num = str(item.get("numero") or "").strip()
                if num and num not in actuales:
                    faltantes_por_mun.setdefault((est, mun), []).append(item)

    nuevos = 0
    municipios_visitados = 0
    for (est, mun), pendientes in list(faltantes_por_mun.items())[:max_municipios]:
        municipios_visitados += 1
        log.info("Refreshing coordinates for %s/%s (%d unmapped permits)", est, mun, len(pendientes))
        scrapeados = {r["numero"]: r for r in scrape_municipio(est, mun, delay=0.8)}
        for r in scrapeados.values():
            if r["numero"] not in actuales and es_coordenada_valida_mx(r["latitud"], r["longitud"]):
                actuales[r["numero"]] = r
                nuevos += 1

        if usar_nominatim:
            for item in pendientes:
                num = str(item["numero"]).strip()
                if num in actuales:
                    continue
                direccion = str(item.get("direccion") or "").strip()
                if not direccion:
                    continue
                coords = geocode_address_nominatim(direccion, mun, est)
                time.sleep(1.1)  # Nominatim usage policy: <= 1 req/sec
                if coords:
                    actuales[num] = {
                        "numero": num,
                        "estado": est,
                        "municipio": mun,
                        "latitud": coords[0],
                        "longitud": coords[1],
                    }
                    nuevos += 1

    if nuevos > 0:
        filas_ordenadas = sorted(actuales.values(), key=lambda x: x["numero"])
        pq.write_table(
            pa.Table.from_pylist(filas_ordenadas, schema=tabla.schema),
            parquet_path,
            compression="zstd",
        )
        log.info("Updated %s with %d new station coordinates.", parquet_path, nuevos)

    return {
        "municipios_con_faltantes": len(faltantes_por_mun),
        "municipios_visitados": municipios_visitados,
        "nuevas_coordenadas": nuevos,
        "total_semilla": len(actuales),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Discover and persist coordinates for newly issued CRE station permits."
    )
    parser.add_argument("--data-dir", type=Path, default=PUBLIC_DATA)
    parser.add_argument("--no-nominatim", action="store_true")
    parser.add_argument("--max-municipios", type=int, default=40)
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s | %(levelname)-7s | %(message)s",
    )
    res = refrescar_coordenadas_faltantes(
        data_dir=args.data_dir,
        usar_nominatim=not args.no_nominatim,
        max_municipios=args.max_municipios,
    )
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
