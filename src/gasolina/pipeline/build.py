"""
Phase 1 Static Batch Builder CLI (`python -m gasolina.pipeline.build`).

Standardized daily ETL flow:
1. Loads `ubicaciones_gasolineras.parquet` seed + merges live Official Government XML
   coordinates (`publicaciones/places`, ~15,000 permits) so new permits appear automatically.
2. Fetches daily CNE fuel prices across Mexico with bounded concurrency & retries.
3. Applies price outlier filtering, canonical permit deduplication, and intra-municipality
   spatial coherence filtering (>120 km rogue coordinate protection).
4. Preserves prior static JSON (`fuente="cache_vencido"`) if CNE hiccups on a municipality.
5. Emits `/data/catalogo.json`, `/data/municipios_bbox.json`, and `/data/meta.json`.
"""
from __future__ import annotations

import argparse
import json
import logging
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from gasolina.config.paths import (
    CATALOGO_MUNICIPIOS_PATH,
    PUBLIC_DATA,
    UBICACIONES_GASOLINERAS_PARQUET_PATH,
)
from gasolina.config.timezone import get_mexico_now, to_mexico_tz
from gasolina.pipeline.seeds import (
    cargar_catalogo_municipios,
    cargar_ubicaciones_agrupadas,
    exportar_catalogo_estatico,
    exportar_municipios_bbox,
    fusionar_precios_y_ubicaciones,
    ruta_json_municipio,
)
from gasolina.scraping.cre_gasolina import (
    construir_respuesta_gasolina,
    fetch_official_places_coords,
    transform_gas_prices,
)

log = logging.getLogger(__name__)

STALE_THRESHOLD_SECONDS = 24 * 3600


@dataclass(frozen=True)
class TareaMunicipio:
    estado: str
    municipio: str
    entidad_id: int
    municipio_id: str


@dataclass
class ResultadoMunicipio:
    estado: str
    municipio: str
    estado_corrida: str  # "actualizado" | "vacio" | "preservado_stale" | "error"
    estaciones: int = 0
    sin_coordenadas: int = 0
    detalle_error: str | None = None


def _es_fecha_vencida(fecha_iso: str | None, ahora: datetime | None = None) -> bool:
    if not fecha_iso:
        return True
    try:
        dt = datetime.fromisoformat(fecha_iso)
    except ValueError:
        return True
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    ref = ahora or get_mexico_now()
    return (ref - to_mexico_tz(dt)).total_seconds() >= STALE_THRESHOLD_SECONDS


def _preservar_json_previo(destino: Path, ahora: datetime) -> tuple[bool, int, int]:
    """
    If `destino` exists from a previous run, preserves it and marks `fuente="cache_vencido"`
    when `fecha_datos` is older than 24h. Returns `(preserved, total_stations, unmapped_count)`.
    """
    if not destino.is_file():
        return False, 0, 0
    try:
        with open(destino, encoding="utf-8") as f:
            previo = json.load(f)
        datos = previo.get("datos") or []
        if not datos:
            return False, 0, 0

        if (
            _es_fecha_vencida(previo.get("fecha_datos"), ahora=ahora)
            and previo.get("fuente") != "cache_vencido"
        ):
            previo["fuente"] = "cache_vencido"
            with open(destino, "w", encoding="utf-8") as f:
                json.dump(previo, f, ensure_ascii=False, separators=(",", ":"))

        sin_coords = sum(
            1 for d in datos if d.get("latitud") is None or d.get("longitud") is None
        )
        return True, len(datos), sin_coords
    except Exception as e:  # noqa: BLE001
        log.warning("Could not read prior JSON %s: %s", destino, e)
        return False, 0, 0


def _construir_lista_tareas(
    catalogo: dict[str, Any],
    pares_semilla: set[tuple[str, str]],
    output_dir: Path,
    estado: str | None = None,
    municipio: str | None = None,
    seeded_only: bool = False,
) -> list[TareaMunicipio]:
    est_filtro = estado.strip().lower() if estado else None
    mun_filtro = municipio.strip().lower() if municipio else None

    tareas: list[TareaMunicipio] = []
    for est_raw, est_info in sorted(catalogo.items()):
        est_norm = est_raw.strip().lower()
        if est_filtro and est_norm != est_filtro:
            continue
        entidad_id = int(est_info["id"])
        for mun_raw, mun_info in sorted(est_info.get("municipios", {}).items()):
            mun_norm = mun_raw.strip().lower()
            if mun_filtro and mun_norm != mun_filtro:
                continue

            if not est_filtro and seeded_only:
                tiene_previo = ruta_json_municipio(output_dir, est_norm, mun_norm).is_file()
                if (est_norm, mun_norm) not in pares_semilla and not tiene_previo:
                    continue

            tareas.append(
                TareaMunicipio(
                    estado=est_norm,
                    municipio=mun_norm,
                    entidad_id=entidad_id,
                    municipio_id=str(mun_info["id"]),
                )
            )
    return tareas


def _escanear_activos_en_disco(output_dir: Path) -> tuple[dict[str, list[str]], int, int]:
    activos: dict[str, set[str]] = {}
    total_estaciones = 0
    sin_coords = 0

    raiz = output_dir / "gasolina"
    if not raiz.is_dir():
        return {}, 0, 0

    for archivo in raiz.rglob("*.json"):
        try:
            with open(archivo, encoding="utf-8") as f:
                data = json.load(f)
            datos = data.get("datos") or []
            est = str(data.get("estado") or "").strip().lower()
            mun = str(data.get("municipio") or "").strip().lower()
            if est and mun and len(datos) > 0:
                activos.setdefault(est, set()).add(mun)
                total_estaciones += len(datos)
                sin_coords += sum(
                    1 for d in datos if d.get("latitud") is None or d.get("longitud") is None
                )
        except Exception as exc:  # noqa: BLE001
            log.debug("Skipping unreadable JSON %s: %s", archivo, exc)
            continue

    ordenados = {est: sorted(muns) for est, muns in sorted(activos.items())}
    return ordenados, total_estaciones, sin_coords


def ejecutar_build(
    output_dir: Path = PUBLIC_DATA,
    estado: str | None = None,
    municipio: str | None = None,
    todos: bool = False,
    seeded_only: bool = False,
    sync_official_xml: bool = True,
    workers: int = 10,
    delay_s: float = 0.02,
    catalogo_path: Path = CATALOGO_MUNICIPIOS_PATH,
    parquet_path: Path = UBICACIONES_GASOLINERAS_PARQUET_PATH,
    fetch_fn: Callable[[str, str, int, str], list[dict[str, Any]]] = transform_gas_prices,
) -> dict[str, Any]:
    """
    Executes the standardized static ETL build pipeline.
    """
    if municipio and not estado:
        raise ValueError("--municipio requires --estado.")
    if not estado and not todos:
        raise ValueError("Specify --estado [--municipio] or --all.")

    output_dir.mkdir(parents=True, exist_ok=True)
    exportar_catalogo_estatico(output_dir=output_dir, catalogo_path=catalogo_path)

    catalogo = cargar_catalogo_municipios(catalogo_path)
    coords_por_permiso, pares_semilla = cargar_ubicaciones_agrupadas(parquet_path)

    # Overlay live official government XML coordinates (`publicaciones/places`) when enabled
    permisos_xml_nuevos = 0
    if sync_official_xml and fetch_fn is transform_gas_prices:
        try:
            oficiales = fetch_official_places_coords()
            permisos_xml_nuevos = len(set(oficiales) - set(coords_por_permiso))
            coords_por_permiso.update(oficiales)
        except Exception as e:  # noqa: BLE001
            log.warning(
                "Official XML sync unavailable (%s); continuing with Parquet seed (%d permits).",
                e,
                len(coords_por_permiso),
            )

    tareas = _construir_lista_tareas(
        catalogo=catalogo,
        pares_semilla=pares_semilla,
        output_dir=output_dir,
        estado=estado,
        municipio=municipio,
        seeded_only=seeded_only,
    )
    if not tareas:
        raise ValueError("No matching municipalities found in catalog.")

    ahora = get_mexico_now()
    workers = max(1, min(int(workers), 20))

    def _procesar(t: TareaMunicipio) -> ResultadoMunicipio:
        if delay_s > 0:
            time.sleep(delay_s)
        destino = ruta_json_municipio(output_dir, t.estado, t.municipio)
        try:
            precios = fetch_fn(t.estado, t.municipio, t.entidad_id, t.municipio_id)
        except Exception as e:  # noqa: BLE001
            log.warning("CNE fetch failed for %s/%s: %s", t.estado, t.municipio, e)
            preservado, n_est, n_sin = _preservar_json_previo(destino, ahora=ahora)
            if preservado:
                return ResultadoMunicipio(
                    estado=t.estado,
                    municipio=t.municipio,
                    estado_corrida="preservado_stale",
                    estaciones=n_est,
                    sin_coordenadas=n_sin,
                    detalle_error=str(e),
                )
            return ResultadoMunicipio(
                estado=t.estado,
                municipio=t.municipio,
                estado_corrida="error",
                detalle_error=str(e),
            )

        if not precios:
            # Authoritative empty list from CNE: if the last station in this municipality
            # closed permanently, remove any leftover cached JSON so ghost stations never linger.
            if destino.is_file():
                destino.unlink(missing_ok=True)
                log.info("Removed retired municipality JSON (0 active CNE stations): %s", destino)
            return ResultadoMunicipio(
                estado=t.estado,
                municipio=t.municipio,
                estado_corrida="vacio",
            )

        fusionados = fusionar_precios_y_ubicaciones(precios, coords_por_permiso)
        sin_coords = sum(
            1 for f in fusionados if f.get("latitud") is None or f.get("longitud") is None
        )
        payload = construir_respuesta_gasolina(
            fusionados, t.estado, t.municipio, fuente="static"
        )
        destino.parent.mkdir(parents=True, exist_ok=True)
        with open(destino, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

        return ResultadoMunicipio(
            estado=t.estado,
            municipio=t.municipio,
            estado_corrida="actualizado",
            estaciones=len(fusionados),
            sin_coordenadas=sin_coords,
        )

    resultados: list[ResultadoMunicipio] = []
    if workers == 1 or len(tareas) == 1:
        resultados.extend(_procesar(t) for t in tareas)
    else:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futuros = {pool.submit(_procesar, t): t for t in tareas}
            resultados.extend(fut.result() for fut in as_completed(futuros))

    # Export bbox index AFTER generating municipality JSONs so newly covered municipalities are indexed
    exportar_municipios_bbox(output_dir=output_dir, parquet_path=parquet_path)

    activos_disco, total_est_disco, sin_coords_disco = _escanear_activos_en_disco(output_dir)
    total_mun_activos = sum(len(v) for v in activos_disco.values())

    meta_payload = {
        "generado_en": ahora.isoformat(),
        "total_municipios_activos": total_mun_activos,
        "total_estaciones": total_est_disco,
        "permisos_sin_coordenadas": sin_coords_disco,
        "activos": activos_disco,
    }
    with open(output_dir / "meta.json", "w", encoding="utf-8") as f:
        json.dump(meta_payload, f, ensure_ascii=False, separators=(",", ":"))

    conteo = {
        "procesados": len(resultados),
        "actualizados": sum(1 for r in resultados if r.estado_corrida == "actualizado"),
        "vacios": sum(1 for r in resultados if r.estado_corrida == "vacio"),
        "preservados_stale": sum(
            1 for r in resultados if r.estado_corrida == "preservado_stale"
        ),
        "errores": sum(1 for r in resultados if r.estado_corrida == "error"),
        "municipios_activos": total_mun_activos,
        "estaciones_totales": total_est_disco,
        "permisos_sin_coordenadas": sin_coords_disco,
        "permisos_xml_adicionales": permisos_xml_nuevos,
    }
    log.info("Build summary: %s", conteo)
    return conteo


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Generate standardized static JSON fuel price datasets for GitHub Pages."
    )
    parser.add_argument("--estado", type=str, default=None, help="State name (e.g. 'sonora').")
    parser.add_argument("--municipio", type=str, default=None, help="Municipality name (e.g. 'hermosillo').")
    parser.add_argument("--all", dest="todos", action="store_true", help="Build full national dataset (all 2,476 municipalities).")
    parser.add_argument(
        "--seeded-only",
        action="store_true",
        help="Restrict --all to municipalities already present in seed or prior output.",
    )
    parser.add_argument(
        "--no-official-xml",
        action="store_true",
        help="Skip live official CRE/CNE XML sync and use Parquet seed only.",
    )
    parser.add_argument("--workers", type=int, default=10, help="Max concurrent CNE HTTP workers (1-20).")
    parser.add_argument("--delay", type=float, default=0.02, help="Polite per-worker delay in seconds.")
    parser.add_argument(
        "--output",
        type=Path,
        default=PUBLIC_DATA,
        help="Target directory for static JSON output (default: datos/public).",
    )
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s | %(levelname)-7s | %(message)s",
        datefmt="%H:%M:%S",
    )

    resumen = ejecutar_build(
        output_dir=args.output,
        estado=args.estado,
        municipio=args.municipio,
        todos=args.todos,
        seeded_only=args.seeded_only,
        sync_official_xml=not args.no_official_xml,
        workers=args.workers,
        delay_s=args.delay,
    )
    print(json.dumps(resumen, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
