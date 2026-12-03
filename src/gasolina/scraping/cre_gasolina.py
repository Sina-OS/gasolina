"""
CRE / CNE fuel price extraction and BeautifulSoup station coordinate scraping.
Decoupled from database/ORM dependencies for serverless static generation.
"""
import logging
import re
import time
import unicodedata
from typing import Any, Dict, List, Optional

import pandas as pd
import requests
from bs4 import BeautifulSoup, Tag

from gasolina.config.credentials import (
    HEADERS,
    cne_refer,
    gasolina_api_rest,
    gasolineras_ubi,
)
from gasolina.config.timezone import get_mexico_now

log = logging.getLogger(__name__)

GAS_COLUMN_MAP: Dict[str, str] = {
    "Numero": "numero",
    "Nombre": "nombre",
    "Direccion": "direccion",
    "Diesel": "diesel",
    "Magna": "magna",
    "Premium": "premium",
    "Latitud": "latitud",
    "Longitud": "longitud",
}

GAS_FLOAT_COLS: List[str] = ["diesel", "magna", "premium", "latitud", "longitud"]


def _build_catalogo_js(mun_dict: Dict[str, Any]) -> Dict[str, List[str]]:
    """Builds `{ estado: [municipio, ...] }` lookup dictionary for frontend selectors."""
    return {
        estado.lower(): sorted(m.lower() for m in info["municipios"].keys())
        for estado, info in mun_dict.items()
    }


def extract_gas_prices(entidad_id: int, municipio_id: str) -> Dict[str, Any]:
    """Queries the official CNE/CRE REST endpoint for a given state and municipality ID."""
    params: Dict[str, Any] = {
        "entidadId": entidad_id,
        "municipioId": municipio_id,
    }
    headers: Dict[str, str] = {"User-Agent": "Mozilla/5.0", "Referer": cne_refer}
    response = requests.get(gasolina_api_rest, params=params, headers=headers, timeout=15)
    response.raise_for_status()
    return response.json()


def transform_gas_prices(
    estado: str,
    municipio: str,
    entidad_id: int,
    municipio_id: str,
) -> List[Dict[str, Any]]:
    """
    Extracts fuel prices from the CNE/CRE API and pivots Magna, Premium, and Diesel
    prices per station permit (`numero`).
    """
    data = extract_gas_prices(entidad_id, municipio_id)
    df = pd.DataFrame(data.get("Value", []))

    if df.empty:
        return []

    mapa_productos = {
        sp: (
            "Premium" if "Premium" in str(sp) else
            "Magna" if "Regular" in str(sp) else
            "Diesel" if "Diésel" in str(sp) else
            "Otro"
        )
        for sp in df["SubProducto"].unique()
    }
    df["Combustible"] = df["SubProducto"].map(mapa_productos)

    df_pivot = df.pivot_table(
        index=["Numero", "Nombre", "Direccion"],
        columns="Combustible",
        values="PrecioVigente",
        aggfunc="first",
    ).reset_index()
    df_pivot.columns.name = None

    for col in ["Magna", "Premium", "Diesel"]:
        if col not in df_pivot.columns:
            df_pivot[col] = None

    def _clean_price(val: Any) -> Optional[float]:
        if val is None or pd.isna(val):
            return None
        return float(val)

    ahora = get_mexico_now().isoformat()
    registros: List[Dict[str, Any]] = [
        {
            "numero": row["Numero"],
            "estado": estado.lower(),
            "municipio": municipio.lower(),
            "nombre": row["Nombre"],
            "direccion": row["Direccion"],
            "magna": _clean_price(row.get("Magna")),
            "premium": _clean_price(row.get("Premium")),
            "diesel": _clean_price(row.get("Diesel")),
            "fecha_extraccion": ahora,
        }
        for _, row in df_pivot.iterrows()
    ]

    return registros


def _slugify(text: str) -> str:
    text = text.lower().strip()
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")


def _get_station_links(estado: str, municipio: str) -> List[str]:
    """Extracts detail page URLs for all gas stations in a municipality."""
    url = f"{gasolineras_ubi}/{_slugify(estado)}/{_slugify(municipio)}/"

    try:
        response = requests.get(url, headers=HEADERS, timeout=15)
        if response.status_code == 404:
            log.warning("Page not found: %s", url)
            return []
        response.raise_for_status()
    except requests.RequestException as e:
        log.error("Network error on listing %s/%s: %s", estado, municipio, e)
        return []

    soup = BeautifulSoup(response.text, "html.parser")
    links: List[str] = [
        str(href)
        for a in soup.find_all("a", href=True)
        if isinstance(a, Tag)
        and (href := a.get("href"))
        and "/estacion/" in str(href)
    ]

    log.info("  %s: %d stations found", municipio, len(links))
    return links


def _scrape_station(url: str) -> Optional[Dict[str, Any]]:
    """Extracts CRE permit number and Leaflet coordinates from a station detail page."""
    try:
        response = requests.get(url, headers=HEADERS, timeout=15)
        response.raise_for_status()
    except requests.RequestException as e:
        log.error("Network error on detail %s: %s", url, e)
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
        if not isinstance(script, Tag):
            continue
        if not script.string or "setView" not in script.string:
            continue
        m = re.search(r"(\d+\.\d+),\s*(-\d+\.\d+)", script.string)
        if m:
            lat = float(m.group(1))
            lng = float(m.group(2))
            break

    if not permiso or lat is None or lng is None:
        log.warning("Incomplete station data — permiso=%s, lat=%s | %s", permiso, lat, url)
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
    """Scrapes coordinates for all gas stations in `(estado, municipio)`."""
    links = _get_station_links(estado, municipio)
    if not links:
        log.warning("No links found for %s/%s", estado, municipio)
        return []

    resultados: List[Dict[str, Any]] = []
    total = len(links)

    for i, link in enumerate(links, 1):
        log.info("    [%d/%d] %s", i, total, link.split("/")[-2])
        data = _scrape_station(link)
        if data:
            resultados.append({
                "numero": data["permiso"],
                "latitud": data["latitud"],
                "longitud": data["longitud"],
                "estado": estado.lower(),
                "municipio": municipio.lower(),
            })
        time.sleep(delay)

    log.info("  Completed %s: %d/%d stations extracted", municipio, len(resultados), total)
    return resultados


def construir_respuesta_gasolina(
    registros: list[dict[str, Any]],
    estado: str,
    municipio: str,
    fuente: str = "static",
) -> Dict[str, Any]:
    """Formats station records into the standard JSON contract consumed by the PWA."""
    fecha_datos = next(
        (r.get("fecha_extraccion") for r in registros if r.get("fecha_extraccion") is not None),
        None,
    )
    return {
        "status": "ok",
        "fuente": fuente,
        "fecha_datos": fecha_datos,
        "estado": estado.lower(),
        "municipio": municipio.lower(),
        "total": len(registros),
        "datos": registros,
    }
