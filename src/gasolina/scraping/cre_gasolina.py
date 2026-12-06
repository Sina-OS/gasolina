"""
CRE / CNE fuel price extraction, Official Government XML coordinate ingestion,
and fallback geocoding utilities.

Standardized ETL guarantees:
- Canonical permit normalization (`PL/...` and `CNE/PL/...`, uppercase, slash-trimmed).
- Control-character stripping & Unicode NFC normalization on station names and addresses.
- Accent/case-insensitive fuel classification ("Diésel" / "Diesel" / "DIÉSEL").
- Strict deduplication (1 record per permit `numero`).
- Plausible MXN/liter price filter (`10.0 <= price <= 50.0`, rejects $0, negative, or decimal typos).
- Authoritative government-declared coordinates (`publicaciones/places` XML) validated within Mexico bounds.
"""
from __future__ import annotations

import logging
import math
import re
import threading
import time
import unicodedata
import xml.etree.ElementTree as ET
from typing import Any

import pandas as pd
import requests
from bs4 import BeautifulSoup, Tag
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from gasolina.config.credentials import (
    HEADERS,
    cne_places_xml_url,
    cne_refer,
    gasolina_api_rest,
    gasolineras_ubi,
)
from gasolina.config.timezone import get_mexico_now

log = logging.getLogger(__name__)

# Geographic bounding box for Mexico (including Baja California & Cozumel)
LAT_MIN_MX = 14.0
LAT_MAX_MX = 33.5
LNG_MIN_MX = -118.5
LNG_MAX_MX = -86.0

# Plausible retail fuel price range in MXN per liter (guards against CNE data-entry typos)
PRECIO_MIN_MXN = 10.0
PRECIO_MAX_MXN = 50.0

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]+")
_SLASH_SPACES_RE = re.compile(r"\s*/\s*")

_thread_local = threading.local()


def _strip_accents(text: str) -> str:
    norm = unicodedata.normalize("NFD", text)
    return "".join(c for c in norm if unicodedata.category(c) != "Mn")


def slugify(text: str) -> str:
    """Deterministic URL-safe ASCII kebab-case slug (mirrored in frontend `slugify`)."""
    clean = _strip_accents(text.lower().strip())
    clean = re.sub(r"[^a-z0-9]+", "-", clean)
    return clean.strip("-")


_slugify = slugify


def normalizar_permiso(val: Any) -> str:
    """
    Canonicalizes a CRE / CNE permit identifier (e.g. `PL/10156/EXP/ES/2015` or
    `CNE/PL/693/EXP/ES/2026`), removing control characters, normalizing slashes,
    and uppercasing.
    """
    if val is None or pd.isna(val):
        return ""
    limpio = _CONTROL_CHARS_RE.sub(" ", str(val))
    limpio = _SLASH_SPACES_RE.sub("/", limpio)
    limpio = " ".join(limpio.split()).strip().upper()
    return limpio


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


def limpiar_precio_mxn(val: Any) -> float | None:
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
    """Strips control chars, normalizes Unicode NFC, and collapses repeated spaces."""
    if val is None or pd.isna(val):
        return ""
    s = unicodedata.normalize("NFC", _CONTROL_CHARS_RE.sub(" ", str(val)))
    return " ".join(s.split()).strip()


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
        adapter = HTTPAdapter(max_retries=retry, pool_connections=20, pool_maxsize=20)
        session.mount("https://", adapter)
        session.mount("http://", adapter)
        _thread_local.session = session
    return session


def parse_official_places_xml(xml_bytes: bytes) -> dict[str, dict[str, float]]:
    """
    Parses the official CRE/CNE `places` XML payload (`Acuerdo A/041/2018`),
    extracting `{ permit_numero: {"latitud": lat, "longitud": lng} }` for all
    entries with valid Mexico coordinates.
    """
    root = ET.fromstring(xml_bytes)
    resultado: dict[str, dict[str, float]] = {}

    for place in root.findall("place"):
        permiso = normalizar_permiso(place.findtext("cre_id"))
        if not permiso:
            continue
        loc = place.find("location")
        if loc is None:
            continue
        x_txt = (loc.findtext("x") or "").strip()
        y_txt = (loc.findtext("y") or "").strip()
        if not x_txt or not y_txt:
            continue
        try:
            lng = float(x_txt)
            lat = float(y_txt)
        except ValueError:
            continue

        if es_coordenada_valida_mx(lat, lng):
            resultado[permiso] = {
                "latitud": round(lat, 6),
                "longitud": round(lng, 6),
            }

    return resultado


def fetch_official_places_coords(
    url: str = cne_places_xml_url,
    timeout: float = 30.0,
    session: requests.Session | None = None,
) -> dict[str, dict[str, float]]:
    """
    Downloads and parses the official government station registry XML (~15,000 permits).
    """
    http = session or _get_http_session()
    resp = http.get(url, headers={"User-Agent": HEADERS["User-Agent"]}, timeout=timeout)
    resp.raise_for_status()
    coords = parse_official_places_xml(resp.content)
    log.info("Loaded %d official government station coordinates from %s", len(coords), url)
    return coords


def _build_catalogo_js(mun_dict: dict[str, Any]) -> dict[str, list[str]]:
    """Builds `{ estado: [municipio, ...] }` lookup dictionary with normalized lowercase keys."""
    return {
        estado.strip().lower(): sorted(
            m.strip().lower() for m in info.get("municipios", {})
        )
        for estado, info in mun_dict.items()
    }


def extract_gas_prices(
    entidad_id: int,
    municipio_id: str,
    timeout: float = 15.0,
    session: requests.Session | None = None,
) -> dict[str, Any]:
    """Queries the official CNE/CRE REST endpoint for `(entidad_id, municipio_id)`."""
    params: dict[str, Any] = {
        "entidadId": f"{int(entidad_id):02d}",
        "municipioId": str(municipio_id).strip(),
    }
    headers: dict[str, str] = {
        "User-Agent": HEADERS["User-Agent"],
        "Accept": "application/json",
        "Referer": cne_refer,
    }
    http = session or _get_http_session()
    response = http.get(gasolina_api_rest, params=params, headers=headers, timeout=timeout)
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict):
        raise TypeError(f"Unexpected CNE payload type: {type(data).__name__}")
    if data.get("Success") is False:
        raise RuntimeError(f"CNE API reported error: {data.get('Errors')}")
    return data


def transform_gas_prices(
    estado: str,
    municipio: str,
    entidad_id: int,
    municipio_id: str,
    raw_data: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """
    Extracts and normalizes Magna, Premium, and Diesel prices per unique permit (`numero`).
    `raw_data` may be injected directly in unit tests to bypass network I/O.
    """
    data = raw_data if raw_data is not None else extract_gas_prices(entidad_id, municipio_id)
    items = data.get("Value") or []
    if not items or not isinstance(items, list):
        return []

    df = pd.DataFrame([i for i in items if isinstance(i, dict)])
    required = {"Numero", "SubProducto", "PrecioVigente"}
    if df.empty or not required.issubset(df.columns):
        return []

    df["Numero"] = df["Numero"].map(normalizar_permiso)
    df = df[df["Numero"] != ""]
    if df.empty:
        return []

    df["Nombre"] = df["Nombre"].map(_limpiar_texto) if "Nombre" in df.columns else ""
    df["Direccion"] = df["Direccion"].map(_limpiar_texto) if "Direccion" in df.columns else ""
    df["Combustible"] = df["SubProducto"].map(_clasificar_combustible)
    df["PrecioLimpio"] = df["PrecioVigente"].map(limpiar_precio_mxn)

    # Deduplicate station metadata strictly by canonical permit `Numero`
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
    estado_norm = _limpiar_texto(estado).lower()
    mun_norm = _limpiar_texto(municipio).lower()

    registros: list[dict[str, Any]] = []
    for _, row in merged.iterrows():
        magna = limpiar_precio_mxn(row.get("Magna"))
        premium = limpiar_precio_mxn(row.get("Premium"))
        diesel = limpiar_precio_mxn(row.get("Diesel"))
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


def _get_station_links(estado: str, municipio: str) -> list[str]:
    """Extracts detail page URLs for all gas stations in a municipality (secondary fallback)."""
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
    links: list[str] = []
    for a in soup.find_all("a", href=True):
        if isinstance(a, Tag) and (href := a.get("href")) and "/estacion/" in str(href):
            href_str = str(href)
            if href_str not in seen:
                seen.add(href_str)
                links.append(href_str)

    return links


def _scrape_station(url: str) -> dict[str, Any] | None:
    """Extracts permit number and validated Mexico coordinates from a station page."""
    http = _get_http_session()
    try:
        response = http.get(url, headers=HEADERS, timeout=15)
        response.raise_for_status()
    except requests.RequestException as e:
        log.error("Network error on station detail %s: %s", url, e)
        return None

    soup = BeautifulSoup(response.text, "html.parser")

    permiso: str | None = None
    for li in soup.find_all("li"):
        if not isinstance(li, Tag):
            continue
        strong = li.find("strong")
        if not isinstance(strong, Tag):
            continue
        if strong.string and "Permiso" in str(strong.string):
            permiso = normalizar_permiso(li.get_text(strip=True).replace("Permiso:", ""))
            break

    lat: float | None = None
    lng: float | None = None
    for script in soup.find_all("script"):
        if not isinstance(script, Tag) or not script.string or "setView" not in script.string:
            continue
        m = re.search(r"(-?\d+\.\d+),\s*(-?\d+\.\d+)", script.string)
        if m:
            cand_lat = float(m.group(1))
            cand_lng = float(m.group(2))
            if es_coordenada_valida_mx(cand_lat, cand_lng):
                lat, lng = round(cand_lat, 6), round(cand_lng, 6)
                break
            log.warning(
                "Discarding out-of-bounds scraped coordinates (%s, %s) at %s",
                cand_lat,
                cand_lng,
                url,
            )

    if not permiso or lat is None or lng is None:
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
) -> list[dict[str, Any]]:
    """Scrapes validated coordinates for stations in `(estado, municipio)` (secondary fallback)."""
    links = _get_station_links(estado, municipio)
    if not links:
        return []

    resultados: list[dict[str, Any]] = []
    for link in links:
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

    return resultados


def geocode_address_nominatim(
    direccion: str,
    municipio: str,
    estado: str,
    timeout: float = 10.0,
) -> tuple[float, float] | None:
    """
    Tertiary OpenStreetMap Nominatim fallback geocoder for brand-new permits
    whose `<location>` is still blank in the government XML.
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
) -> dict[str, Any]:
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
