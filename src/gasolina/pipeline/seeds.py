"""
Seed readers, spatial outlier filters, bounding-box indexer, and static JSON generator.

Joins official CRE/CNE coordinates (`publicaciones/places` XML + `ubicaciones_gasolineras.parquet`)
onto CNE price records and enforces intra-municipality spatial coherence so rogue coordinates
in another state can never distort Leaflet bounds or Haversine proximity.
"""
from __future__ import annotations

import json
import logging
import math
from pathlib import Path
from statistics import median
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
    normalizar_permiso,
    slugify,
    transform_gas_prices,
)

log = logging.getLogger(__name__)

# Maximum plausible distance (km) from a municipality's station median before a pin
# is treated as a cross-state data-entry error (Mexican municipalities are <120 km from their urban core).
MAX_MUNICIPIO_RADIUS_KM = 120.0


def haversine_km(la1: float, lo1: float, la2: float, lo2: float) -> float:
    """Great-circle distance in kilometers between two WGS84 coordinates."""
    r = 6371.0
    dla = math.radians(la2 - la1)
    dlo = math.radians(lo2 - lo1)
    a = (
        math.sin(dla / 2) ** 2
        + math.cos(math.radians(la1))
        * math.cos(math.radians(la2))
        * math.sin(dlo / 2) ** 2
    )
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def filtrar_puntos_coherentes_municipio(
    puntos: list[tuple[str, float, float]],
    max_radius_km: float = MAX_MUNICIPIO_RADIUS_KM,
) -> set[str]:
    """
    Given `[(numero, lat, lng), ...]` for a single municipality, returns the set of
    `numero` permits whose coordinates are spatially coherent with the municipality's
    median cluster (when `>= 3` stations exist). Filters out cross-state declaration typos.
    """
    if len(puntos) < 3:
        return {num for num, _, _ in puntos}

    med_lat = median(la for _, la, _ in puntos)
    med_lng = median(lo for _, _, lo in puntos)

    validos: set[str] = set()
    for num, la, lo in puntos:
        dist = haversine_km(la, lo, med_lat, med_lng)
        if dist <= max_radius_km:
            validos.add(num)
        else:
            log.warning(
                "Discarding cross-municipality spatial outlier %s (%.1f km from municipal median)",
                num,
                dist,
            )
    return validos


def ruta_json_municipio(output_dir: Path, estado: str, municipio: str) -> Path:
    """Deterministic ASCII-slugged path: `<output_dir>/gasolina/<slug_estado>/<slug_mun>.json`."""
    return output_dir / "gasolina" / slugify(estado) / f"{slugify(municipio)}.json"


def cargar_catalogo_municipios(
    catalogo_path: Path = CATALOGO_MUNICIPIOS_PATH,
) -> dict[str, Any]:
    """Loads the raw state/municipality CNE ID catalog from `catalogo_municipios.json`."""
    with open(catalogo_path, encoding="utf-8") as f:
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
    por_permiso_global: bool = True,
) -> dict[str, dict[str, float]]:
    """
    Loads validated Mexico station coordinates keyed by canonical permit (`numero`).
    By default (`por_permiso_global=True`), loads all permits so official XML permits
    not yet tagged with `(estado, municipio)` in the seed still match by permit ID.
    """
    tabla = pq.read_table(
        parquet_path,
        columns=["numero", "estado", "municipio", "latitud", "longitud"],
    )
    if not por_permiso_global:
        if estado:
            tabla = tabla.filter(pc.equal(tabla["estado"], estado.strip().lower()))
        if municipio:
            tabla = tabla.filter(pc.equal(tabla["municipio"], municipio.strip().lower()))

    resultado: dict[str, dict[str, float]] = {}
    for row in tabla.to_pylist():
        lat = row.get("latitud")
        lng = row.get("longitud")
        permiso = normalizar_permiso(row.get("numero"))
        if permiso and es_coordenada_valida_mx(lat, lng):
            resultado[permiso] = {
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
        est = str(row.get("estado") or "").strip().lower()
        mun = str(row.get("municipio") or "").strip().lower()
        if est and mun:
            pares.add((est, mun))
        permiso = normalizar_permiso(row.get("numero"))
        if permiso and es_coordenada_valida_mx(lat, lng):
            coords_por_permiso[permiso] = {
                "latitud": float(lat),
                "longitud": float(lng),
            }
    return coords_por_permiso, pares


def fusionar_precios_y_ubicaciones(
    precios: list[dict[str, Any]],
    ubicaciones: dict[str, dict[str, float]],
    filtrar_outliers_espaciales: bool = True,
) -> list[dict[str, Any]]:
    """
    Attaches validated `latitud` and `longitud` onto CNE price records by permit (`numero`)
    and strips intra-municipality spatial outliers (>120 km from municipal median) while
    preserving every station's prices for KPIs, Ranking, and Calculator.
    """
    candidatos: list[tuple[str, float, float]] = []
    for p in precios:
        num = normalizar_permiso(p["numero"])
        coords = ubicaciones.get(num)
        if coords and es_coordenada_valida_mx(coords.get("latitud"), coords.get("longitud")):
            candidatos.append((num, float(coords["latitud"]), float(coords["longitud"])))

    permisos_coherentes = (
        filtrar_puntos_coherentes_municipio(candidatos)
        if filtrar_outliers_espaciales
        else {num for num, _, _ in candidatos}
    )

    fusionados: list[dict[str, Any]] = []
    for p in precios:
        num = normalizar_permiso(p["numero"])
        coords = ubicaciones.get(num) if num in permisos_coherentes else None
        lat = coords["latitud"] if coords else None
        lng = coords["longitud"] if coords else None
        fusionados.append({
            "numero": num,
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
    Exports `municipios_bbox.json` containing spatially coherent per-municipality
    bounding boxes and centroids for instant client-side GPS municipality detection.
    Also incorporates any generated `output_dir/gasolina/**/*.json` municipalities.
    """
    tabla = pq.read_table(
        parquet_path,
        columns=["numero", "estado", "municipio", "latitud", "longitud"],
    )
    grupos_raw: dict[tuple[str, str], dict[str, tuple[float, float]]] = {}
    for row in tabla.to_pylist():
        lat = row.get("latitud")
        lng = row.get("longitud")
        est = str(row.get("estado") or "").strip().lower()
        mun = str(row.get("municipio") or "").strip().lower()
        num = normalizar_permiso(row.get("numero"))
        if not est or not mun or not num or not es_coordenada_valida_mx(lat, lng):
            continue
        grupos_raw.setdefault((est, mun), {})[num] = (float(lat), float(lng))

    # Enrich with any freshly built CNE municipality JSON files on disk
    raiz_json = output_dir / "gasolina"
    if raiz_json.is_dir():
        for archivo in raiz_json.rglob("*.json"):
            try:
                payload = json.loads(archivo.read_text(encoding="utf-8"))
                est = str(payload.get("estado") or "").strip().lower()
                mun = str(payload.get("municipio") or "").strip().lower()
                if not est or not mun:
                    continue
                for d in payload.get("datos") or []:
                    num = normalizar_permiso(d.get("numero"))
                    lat = d.get("latitud")
                    lng = d.get("longitud")
                    if num and es_coordenada_valida_mx(lat, lng):
                        grupos_raw.setdefault((est, mun), {})[num] = (float(lat), float(lng))
            except Exception as exc:  # noqa: BLE001
                log.debug("Skipping unreadable JSON %s: %s", archivo, exc)
                continue

    items: list[list[Any]] = []
    for (est, mun), mapa_pts in sorted(grupos_raw.items()):
        lista = [(num, la, lo) for num, (la, lo) in mapa_pts.items()]
        validos = filtrar_puntos_coherentes_municipio(lista)
        pts = [(la, lo) for num, la, lo in lista if num in validos]
        if not pts:
            continue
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
    ubicaciones = cargar_ubicaciones_gasolineras(parquet_path=parquet_path)
    fusionados = fusionar_precios_y_ubicaciones(precios, ubicaciones)
    payload = construir_respuesta_gasolina(fusionados, estado, municipio, fuente="static")

    destino = ruta_json_municipio(output_dir, estado, municipio)
    destino.parent.mkdir(parents=True, exist_ok=True)
    with open(destino, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    return destino
