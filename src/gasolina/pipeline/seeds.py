"""
Seed readers and static JSON generator for serverless hosting (GitHub Pages).

Replaces the legacy SQLAlchemy seeder by joining `ubicaciones_gasolineras.parquet`
(11,023 station coordinates) with live CRE/CNE price records in memory and writing
lightweight static JSON payloads per municipality.
"""
from __future__ import annotations

import json
import math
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
    transform_gas_prices,
)


def _clean_coord(val: Any) -> float | None:
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return None
    return float(val)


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
) -> dict[str, dict[str, float | None]]:
    """
    Loads station coordinates keyed by CRE permit (`numero`) from Parquet.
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

    return {
        row["numero"]: {
            "latitud": _clean_coord(row.get("latitud")),
            "longitud": _clean_coord(row.get("longitud")),
        }
        for row in tabla.to_pylist()
    }


def fusionar_precios_y_ubicaciones(
    precios: list[dict[str, Any]],
    ubicaciones: dict[str, dict[str, float | None]],
) -> list[dict[str, Any]]:
    """Attaches `latitud` and `longitud` from seed coordinates onto CRE price records."""
    fusionados: list[dict[str, Any]] = []
    for p in precios:
        coords = ubicaciones.get(p["numero"], {})
        fusionados.append({
            "numero": p["numero"],
            "nombre": p.get("nombre"),
            "direccion": p.get("direccion"),
            "magna": p.get("magna"),
            "premium": p.get("premium"),
            "diesel": p.get("diesel"),
            "latitud": coords.get("latitud"),
            "longitud": coords.get("longitud"),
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


def exportar_municipio_estatico(
    estado: str,
    municipio: str,
    output_dir: Path = PUBLIC_DATA,
    catalogo_path: Path = CATALOGO_MUNICIPIOS_PATH,
    parquet_path: Path = UBICACIONES_GASOLINERAS_PARQUET_PATH,
) -> Path:
    """Fetches CRE prices for a municipality, joins coordinates, and writes static JSON."""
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

    destino = output_dir / "gasolina" / estado.strip().lower() / f"{municipio.strip().lower()}.json"
    destino.parent.mkdir(parents=True, exist_ok=True)
    with open(destino, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    return destino
