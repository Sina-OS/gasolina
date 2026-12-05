"""
Seed readers, bounding-box indexer, and static JSON generator for GitHub Pages.

Joins `ubicaciones_gasolineras.parquet` station coordinates with live CRE/CNE
price records in memory and emits URL-safe slug-partitioned static JSON files.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pyarrow.compute as pc
import pyarrow.parquet as pq

from gasolina.config.paths import (
    CATALOGO_MUNICIPIOS_PATH,
    PUBLIC_DATA,
    UBICACIONES_GASOLINERAS_PARQUET_PATH,
)
from gasolina.scraping.cre_gasolina import (
    _build_catalogo_js,
    construir_respuesta_gasolina,
    es_coordenada_valida_mx,
    slugify,
    transform_gas_prices,
)


def ruta_json_municipio(output_dir: Path, estado: str, municipio: str) -> Path:
    """Deterministic ASCII-slugged path: `<output_dir>/gasolina/<slug_estado>/<slug_mun>.json`."""
    return output_dir / "gasolina" / slugify(estado) / f"{slugify(municipio)}.json"


def cargar_catalogo_municipios(
    catalogo_path: Path = CATALOGO_MUNICIPIOS_PATH,
) -> dict[str, Any]:
    """Loads the raw state/municipality CNE ID catalog from `catalogo_municipios.json`."""
    with open(catalogo_path, "r", encoding="utf-8") as f:
        return json.load(f)


def obtener_ids_municipio(
    estado: str,
    municipio: str,
    catalogo_path: Path = CATALOGO_MUNICIPIOS_PATH,
) -> tuple[int, str] | None:
    """Resolves `(entidad_id, municipio_id)` from normalized state and municipality names."""
    catalogo = cargar_catalogo_municipios(catalogo_path)
    estado_norm = estado.strip().lower()
    mun_norm = municipio.strip().lower()

    for est_nombre, est_info in catalogo.items():
        if est_nombre.strip().lower() == estado_norm:
            entidad_id = int(est_info["id"])
            for mun_nombre, mun_info in est_info.get("municipios", {}).items():
                if mun_nombre.strip().lower() == mun_norm:
                    return entidad_id, str(mun_info["id"])
    return None


def cargar_ubicaciones_gasolineras(
    estado: str | None = None,
    municipio: str | None = None,
    parquet_path: Path = UBICACIONES_GASOLINERAS_PARQUET_PATH,
) -> dict[str, dict[str, float]]:
    """
    Loads validated Mexico station coordinates keyed by CRE permit (`numero`) from Parquet.
    Optionally filters by `(estado, municipio)` using Arrow pushdown predicates.
    """
    tabla = pq.read_table(
        parquet_path,
        columns=["numero", "estado", "municipio", "latitud", "longitud"],
    )
    if estado:
        tabla = tabla.filter(pc.equal(tabla["estado"], estado.strip().lower()))
    if municipio:
        tabla = tabla.filter(pc.equal(tabla["municipio"], municipio.strip().lower()))

    resultado: dict[str, dict[str, float]] = {}
    for row in tabla.to_pylist():
        lat = row.get("latitud")
        lng = row.get("longitud")
        if es_coordenada_valida_mx(lat, lng):
            resultado[str(row["numero"]).strip()] = {
                "latitud": float(lat),
                "longitud": float(lng),
            }
    return resultado


def cargar_ubicaciones_agrupadas(
    parquet_path: Path = UBICACIONES_GASOLINERAS_PARQUET_PATH,
) -> tuple[dict[str, dict[str, float]], set[tuple[str, str]]]:
    """
    Loads the entire Parquet seed once for fast national builds.
    Returns `(permit_coords_map, seeded_municipality_pairs)`.
    """
    tabla = pq.read_table(
        parquet_path,
        columns=["numero", "estado", "municipio", "latitud", "longitud"],
    )
    coords_por_permiso: dict[str, dict[str, float]] = {}
    pares: set[tuple[str, str]] = set()
    for row in tabla.to_pylist():
        lat = row.get("latitud")
        lng = row.get("longitud")
        est = str(row["estado"]).strip().lower()
        mun = str(row["municipio"]).strip().lower()
        pares.add((est, mun))
        if es_coordenada_valida_mx(lat, lng):
            coords_por_permiso[str(row["numero"]).strip()] = {
                "latitud": float(lat),
                "longitud": float(lng),
            }
    return coords_por_permiso, pares


def fusionar_precios_y_ubicaciones(
    precios: list[dict[str, Any]],
    ubicaciones: dict[str, dict[str, float]],
) -> list[dict[str, Any]]:
    """Attaches validated `latitud` and `longitud` onto CRE price records."""
    fusionados: list[dict[str, Any]] = []
    for p in precios:
        coords = ubicaciones.get(p["numero"])
        lat = coords["latitud"] if coords else None
        lng = coords["longitud"] if coords else None
        fusionados.append({
            "numero": p["numero"],
            "nombre": p.get("nombre"),
            "direccion": p.get("direccion"),
            "magna": p.get("magna"),
            "premium": p.get("premium"),
            "diesel": p.get("diesel"),
            "latitud": lat,
            "longitud": lng,
            "fecha_extraccion": p.get("fecha_extraccion"),
        })
    return fusionados


def exportar_catalogo_estatico(
    output_dir: Path = PUBLIC_DATA,
    catalogo_path: Path = CATALOGO_MUNICIPIOS_PATH,
) -> Path:
    """Exports `catalogo.json` (`{"estados": {estado: [municipios]}}`) for static hosting."""
    catalogo_raw = cargar_catalogo_municipios(catalogo_path)
    payload = {"estados": _build_catalogo_js(catalogo_raw)}
    output_dir.mkdir(parents=True, exist_ok=True)
    destino = output_dir / "catalogo.json"
    with open(destino, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    return destino


def exportar_municipios_bbox(
    output_dir: Path = PUBLIC_DATA,
    parquet_path: Path = UBICACIONES_GASOLINERAS_PARQUET_PATH,
) -> Path:
    """
    Exports `municipios_bbox.json` containing compact per-municipality bounding boxes
    and centroids so the PWA can auto-select a user's municipality from GPS offline.

    Schema: `{"municipios": [[estado, municipio, minLat, minLng, maxLat, maxLng, cLat, cLng], ...]}`
    """
    tabla = pq.read_table(
        parquet_path,
        columns=["estado", "municipio", "latitud", "longitud"],
    )
    grupos: dict[tuple[str, str], list[tuple[float, float]]] = {}
    for row in tabla.to_pylist():
        lat = row.get("latitud")
        lng = row.get("longitud")
        if not es_coordenada_valida_mx(lat, lng):
            continue
        clave = (str(row["estado"]).strip().lower(), str(row["municipio"]).strip().lower())
        grupos.setdefault(clave, []).append((float(lat), float(lng)))

    items: list[list[Any]] = []
    for (est, mun), pts in sorted(grupos.items()):
        lats = [p[0] for p in pts]
        lngs = [p[1] for p in pts]
        items.append([
            est,
            mun,
            round(min(lats), 4),
            round(min(lngs), 4),
            round(max(lats), 4),
            round(max(lngs), 4),
            round(sum(lats) / len(lats), 4),
            round(sum(lngs) / len(lngs), 4),
        ])

    output_dir.mkdir(parents=True, exist_ok=True)
    destino = output_dir / "municipios_bbox.json"
    with open(destino, "w", encoding="utf-8") as f:
        json.dump({"municipios": items}, f, ensure_ascii=False, separators=(",", ":"))
    return destino


def exportar_municipio_estatico(
    estado: str,
    municipio: str,
    output_dir: Path = PUBLIC_DATA,
    catalogo_path: Path = CATALOGO_MUNICIPIOS_PATH,
    parquet_path: Path = UBICACIONES_GASOLINERAS_PARQUET_PATH,
) -> Path:
    """Fetches CRE prices for a single municipality, joins coordinates, and writes static JSON."""
    ids = obtener_ids_municipio(estado, municipio, catalogo_path=catalogo_path)
    if ids is None:
        raise ValueError(f"Unknown state/municipality combination: {estado}/{municipio}")

    entidad_id, municipio_id = ids
    precios = transform_gas_prices(estado, municipio, entidad_id, municipio_id)
    ubicaciones = cargar_ubicaciones_gasolineras(
        estado=estado, municipio=municipio, parquet_path=parquet_path
    )
    fusionados = fusionar_precios_y_ubicaciones(precios, ubicaciones)
    payload = construir_respuesta_gasolina(fusionados, estado, municipio, fuente="static")

    destino = ruta_json_municipio(output_dir, estado, municipio)
    destino.parent.mkdir(parents=True, exist_ok=True)
    with open(destino, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    return destino
