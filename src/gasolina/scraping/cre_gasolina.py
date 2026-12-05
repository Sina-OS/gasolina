"""
CRE / CNE fuel price extraction, BeautifulSoup station coordinate scraping,
and Nominatim geocoding fallback.

Hardened against legacy edge cases:
- Accent/case-insensitive fuel classification ("Diésel" / "Diesel" / "DIÉSEL").
- Strict deduplication by CRE permit (`numero`) even when CNE subproducts vary in name/address strings.
- Plausible MXN/liter price filter (rejects $0, negative, or decimal-typo outliers like $2,399/L).
- Strict Mexico geographic bounding-box validation (rejects corrupted coordinates).
- Thread-local HTTP session with exponential backoff retries on transient 429/5xx/network errors.
"""
from __future__ import annotations

import logging
import math
import re
import threading
import time
import unicodedata
from typing import Any, Dict, List, Optional

import pandas as pd
import requests
from bs4 import BeautifulSoup, Tag
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from gasolina.config.credentials import (
    HEADERS,
    cne_refer,
    gasolina_api_rest,
    gasolineras_ubi,
)
from gasolina.config.timezone import get_mexico_now

log = logging.getLogger(__name__)

# Geographic bounding box for Mexico (including Baja California & Islas Marías/Cozumel)
LAT_MIN_MX = 14.0
LAT_MAX_MX = 33.5
LNG_MIN_MX = -118.5
LNG_MAX_MX = -86.0

# Plausible retail fuel price range in MXN per liter (guards against CNE data-entry typos)
PRECIO_MIN_MXN = 10.0
PRECIO_MAX_MXN = 50.0

_thread_local = threading.local()


def _strip_accents(text: str) -> str:
    norm = unicodedata.normalize("NFD", text)
    return "".join(c for c in norm if unicodedata.category(c) != "Mn")


def slugify(text: str) -> str:
    """Deterministic URL-safe ASCII kebab-case slug (mirrored in frontend `slugify`)."""
    clean = _strip_accents(text.lower().strip())
    clean = re.sub(r"[^a-z0-9]+", "-", clean)
    return clean.strip("-")


# Keep underscore alias for backward compatibility
_slugify = slugify


def es_coordenada_valida_mx(lat: Any, lng: Any) -> bool:
    """Returns True iff `(lat, lng)` are finite floats inside Mexico's geographic bounds."""
    try:
        la = float(lat)
        lo = float(lng)
    except (TypeError, ValueError):
        return False
    if math.isnan(la) or math.isnan(lo) or math.isinf(la) or math.isinf(lo):
        return False
    return (LAT_MIN_MX <= la <= LAT_MAX_MX) and (LNG_MIN_MX <= lo <= LNG_MAX_MX)


def limpiar_precio_mxn(val: Any) -> Optional[float]:
    """Validates and rounds a fuel price, returning None for NaN or implausible outliers."""
    if val is None or pd.isna(val):
        return None
    try:
        precio = float(val)
    except (TypeError, ValueError):
        return None
    if math.isnan(precio) or math.isinf(precio):
        return None
    if not (PRECIO_MIN_MXN <= precio <= PRECIO_MAX_MXN):
        log.debug("Discarding implausible fuel price outlier: %s", precio)
        return None
    return round(precio, 2)


def _clasificar_combustible(subproducto: Any) -> str:
    """Accent- and case-insensitive mapping from CNE `SubProducto` to canonical fuel."""
    norm = _strip_accents(str(subproducto or "")).lower()
    if "premium" in norm:
        return "Premium"
    if "regular" in norm or "magna" in norm:
        return "Magna"
    if "diesel" in norm:
        return "Diesel"
    return "Otro"


def _limpiar_texto(val: Any) -> str:
    if val is None or pd.isna(val):
        return ""
    return " ".join(str(val).split()).strip()


def _get_http_session(
    max_retries: int = 3,
    backoff_factor: float = 0.6,
) -> requests.Session:
    """Returns a thread-local `requests.Session` configured with exponential backoff."""
    session: requests.Session | None = getattr(_thread_local, "session", None)
    if session is None:
        session = requests.Session()
        retry = Retry(
            total=max_retries,
            connect=max_retries,
            read=max_retries,
            backoff_factor=backoff_factor,
            status_forcelist=(429, 500, 502, 503, 504),
            allowed_methods=frozenset(["GET"]),
            raise_on_status=False,
        )
        adapter = HTTPAdapter(max_retries=retry, pool_connections=16, pool_maxsize=16)
        session.mount("https://", adapter)
        session.mount("http://", adapter)
        _thread_local.session = session
    return session


def _build_catalogo_js(mun_dict: Dict[str, Any]) -> Dict[str, List[str]]:
    """Builds `{ estado: [municipio, ...] }` lookup dictionary with normalized lowercase keys."""
    return {
        estado.strip().lower(): sorted(
            m.strip().lower() for m in info.get("municipios", {}).keys()
        )
        for estado, info in mun_dict.items()
    }


def extract_gas_prices(
    entidad_id: int,
    municipio_id: str,
    timeout: float = 15.0,
    session: requests.Session | None = None,
) -> Dict[str, Any]:
    """Queries the official CNE/CRE REST endpoint for `(entidad_id, municipio_id)`."""
    params: Dict[str, Any] = {
        "entidadId": f"{int(entidad_id):02d}",
        "municipioId": str(municipio_id).strip(),
    }
    headers: Dict[str, str] = {
        "User-Agent": HEADERS["User-Agent"],
        "Accept": "application/json",
        "Referer": cne_refer,
    }
    http = session or _get_http_session()
    response = http.get(gasolina_api_rest, params=params, headers=headers, timeout=timeout)
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict):
        raise ValueError(f"Unexpected CNE payload type: {type(data).__name__}")
    return data


def transform_gas_prices(
    estado: str,
    municipio: str,
    entidad_id: int,
    municipio_id: str,
    raw_data: Dict[str, Any] | None = None,
) -> List[Dict[str, Any]]:
    """
    Extracts and normalizes Magna, Premium, and Diesel prices per unique CRE permit (`numero`).
    `raw_data` may be injected directly in unit tests to bypass network I/O.
    """
    data = raw_data if raw_data is not None else extract_gas_prices(entidad_id, municipio_id)
    items = data.get("Value") or []
    if not items:
        return []

    df = pd.DataFrame(items)
    required = {"Numero", "SubProducto", "PrecioVigente"}
    if df.empty or not required.issubset(df.columns):
        return []

    df["Numero"] = df["Numero"].map(_limpiar_texto)
    df = df[df["Numero"] != ""]
    if df.empty:
        return []

    df["Nombre"] = df["Nombre"].map(_limpiar_texto) if "Nombre" in df.columns else ""
    df["Direccion"] = df["Direccion"].map(_limpiar_texto) if "Direccion" in df.columns else ""
    df["Combustible"] = df["SubProducto"].map(_clasificar_combustible)
    df["PrecioLimpio"] = df["PrecioVigente"].map(limpiar_precio_mxn)

    # Deduplicate station metadata strictly by permit `Numero`
    meta = (
        df.groupby("Numero", as_index=False)
        .agg({"Nombre": "first", "Direccion": "first"})
    )

    df_valid = df[df["Combustible"].isin(["Magna", "Premium", "Diesel"])]
    if df_valid.empty:
        return []

    df_pivot = (
        df_valid.pivot_table(
            index="Numero",
            columns="Combustible",
            values="PrecioLimpio",
            aggfunc="first",
        )
        .reset_index()
    )
    df_pivot.columns.name = None

    merged = pd.merge(meta, df_pivot, on="Numero", how="inner")

    for col in ("Magna", "Premium", "Diesel"):
        if col not in merged.columns:
            merged[col] = None

    ahora = get_mexico_now().isoformat()
    estado_norm = estado.strip().lower()
    mun_norm = municipio.strip().lower()

    registros: List[Dict[str, Any]] = []
    for _, row in merged.iterrows():
        magna = limpiar_precio_mxn(row.get("Magna"))
        premium = limpiar_precio_mxn(row.get("Premium"))
        diesel = limpiar_precio_mxn(row.get("Diesel"))
        # Skip ghost stations with zero valid prices
        if magna is None and premium is None and diesel is None:
            continue
        registros.append({
            "numero": row["Numero"],
            "estado": estado_norm,
            "municipio": mun_norm,
            "nombre": row["Nombre"] or row["Numero"],
            "direccion": row["Direccion"],
            "magna": magna,
            "premium": premium,
            "diesel": diesel,
            "fecha_extraccion": ahora,
        })

    return registros


def _get_station_links(estado: str, municipio: str) -> List[str]:
    """Extracts detail page URLs for all gas stations in a municipality."""
    url = f"{gasolineras_ubi}/{slugify(estado)}/{slugify(municipio)}/"
    http = _get_http_session()

    try:
        response = http.get(url, headers=HEADERS, timeout=15)
        if response.status_code == 404:
            log.warning("Station listing page not found: %s", url)
            return []
        response.raise_for_status()
    except requests.RequestException as e:
        log.error("Network error on listing %s/%s: %s", estado, municipio, e)
        return []

    soup = BeautifulSoup(response.text, "html.parser")
    seen: set[str] = set()
    links: List[str] = []
    for a in soup.find_all("a", href=True):
        if isinstance(a, Tag) and (href := a.get("href")) and "/estacion/" in str(href):
            href_str = str(href)
            if href_str not in seen:
                seen.add(href_str)
                links.append(href_str)

    log.info("  %s: %d station links found", municipio, len(links))
    return links


def _scrape_station(url: str) -> Optional[Dict[str, Any]]:
    """Extracts CRE permit number and validated Mexico coordinates from a station page."""
    http = _get_http_session()
    try:
        response = http.get(url, headers=HEADERS, timeout=15)
        response.raise_for_status()
    except requests.RequestException as e:
        log.error("Network error on station detail %s: %s", url, e)
        return None

    soup = BeautifulSoup(response.text, "html.parser")

    permiso: Optional[str] = None
    for li in soup.find_all("li"):
        if not isinstance(li, Tag):
            continue
        strong = li.find("strong")
        if not isinstance(strong, Tag):
            continue
        if strong.string and "Permiso" in str(strong.string):
            permiso = li.get_text(strip=True).replace("Permiso:", "").strip()
            break

    lat: Optional[float] = None
    lng: Optional[float] = None
    for script in soup.find_all("script"):
        if not isinstance(script, Tag) or not script.string or "setView" not in script.string:
            continue
        m = re.search(r"(-?\d+\.\d+),\s*(-?\d+\.\d+)", script.string)
        if m:
            cand_lat = float(m.group(1))
            cand_lng = float(m.group(2))
            if es_coordenada_valida_mx(cand_lat, cand_lng):
                lat, lng = cand_lat, cand_lng
                break
            log.warning(
                "Discarding out-of-bounds scraped coordinates (%s, %s) at %s",
                cand_lat,
                cand_lng,
                url,
            )

    if not permiso or lat is None or lng is None:
        log.warning("Incomplete or invalid station data — permiso=%s, lat=%s | %s", permiso, lat, url)
        return None

    return {
        "permiso": permiso,
        "latitud": lat,
        "longitud": lng,
    }


def scrape_municipio(
    estado: str,
    municipio: str,
    delay: float = 1.0,
) -> List[Dict[str, Any]]:
    """Scrapes validated coordinates for all gas stations in `(estado, municipio)`."""
    links = _get_station_links(estado, municipio)
    if not links:
        return []

    resultados: List[Dict[str, Any]] = []
    total = len(links)

    for i, link in enumerate(links, 1):
        log.info("    [%d/%d] %s", i, total, link.rstrip("/").split("/")[-1])
        data = _scrape_station(link)
        if data:
            resultados.append({
                "numero": data["permiso"],
                "latitud": data["latitud"],
                "longitud": data["longitud"],
                "estado": estado.strip().lower(),
                "municipio": municipio.strip().lower(),
            })
        if delay > 0:
            time.sleep(delay)

    log.info("  Completed %s: %d/%d valid stations extracted", municipio, len(resultados), total)
    return resultados


def geocode_address_nominatim(
    direccion: str,
    municipio: str,
    estado: str,
    timeout: float = 10.0,
) -> Optional[tuple[float, float]]:
    """
    Polite OpenStreetMap Nominatim fallback geocoder for newly issued CRE permits
    not yet listed on `gasolinamexico.com.mx`. Enforces Mexico bounding box.
    """
    q_parts = [p.strip() for p in (direccion, municipio, estado, "México") if p and p.strip()]
    if len(q_parts) < 3:
        return None
    http = _get_http_session()
    try:
        resp = http.get(
            "https://nominatim.openstreetmap.org/search",
            params={
                "q": ", ".join(q_parts),
                "format": "jsonv2",
                "limit": 1,
                "countrycodes": "mx",
            },
            headers={"User-Agent": "Sina-OS-Gasolina-Pipeline/0.2 (+https://github.com/Sina-OS/gasolina)"},
            timeout=timeout,
        )
        resp.raise_for_status()
        items = resp.json()
        if isinstance(items, list) and items:
            lat = float(items[0]["lat"])
            lng = float(items[0]["lon"])
            if es_coordenada_valida_mx(lat, lng):
                return round(lat, 6), round(lng, 6)
    except Exception as e:  # noqa: BLE001
        log.debug("Nominatim fallback failed for %s (%s/%s): %s", direccion, estado, municipio, e)
    return None


def construir_respuesta_gasolina(
    registros: list[dict[str, Any]],
    estado: str,
    municipio: str,
    fuente: str = "static",
    fecha_override: str | None = None,
) -> Dict[str, Any]:
    """Formats station records into the standard JSON contract consumed by the PWA."""
    fecha_datos = fecha_override or next(
        (r.get("fecha_extraccion") for r in registros if r.get("fecha_extraccion") is not None),
        None,
    )
    return {
        "status": "ok",
        "fuente": fuente,
        "fecha_datos": fecha_datos,
        "estado": estado.strip().lower(),
        "municipio": municipio.strip().lower(),
        "total": len(registros),
        "datos": registros,
    }
