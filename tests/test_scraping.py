"""Unit tests for CNE price ETL, Official XML parsing, outlier guards, and BS4 scraping."""
from types import SimpleNamespace

import pytest

from gasolina.scraping import cre_gasolina
from gasolina.scraping.cre_gasolina import (
    _scrape_station,
    es_coordenada_valida_mx,
    limpiar_precio_mxn,
    normalizar_permiso,
    parse_official_places_xml,
    transform_gas_prices,
)


def test_normalizar_permiso():
    assert normalizar_permiso(" pl / 10156 / exp / es / 2015 \n") == "PL/10156/EXP/ES/2015"
    assert normalizar_permiso("cne/pl/693/exp/es/2026") == "CNE/PL/693/EXP/ES/2026"
    assert normalizar_permiso(None) == ""


def test_parse_official_places_xml_filters_zero_and_empty_coords():
    xml_sample = b"""<?xml version="1.0" encoding="utf-8"?>
    <places>
      <place place_id="1">
        <name>FEDERICO LOPEZ LOPEZ</name>
        <cre_id>pl/10156/exp/es/2015</cre_id>
        <location><x>-110.8879</x><y>29.17866</y></location>
      </place>
      <place place_id="2">
        <name>ESTACION NUEVA CNE</name>
        <cre_id>CNE/PL/2/EXP/ES/2025</cre_id>
        <location><x>-100.8226</x><y>20.54985</y></location>
      </place>
      <place place_id="3">
        <name>AUTOCONSUMO EN CERO</name>
        <cre_id>PL/11633/EXP/ESA/2015</cre_id>
        <location><x>0.0</x><y>0.0</y></location>
      </place>
      <place place_id="4">
        <name>PERMISO RECIENTE SIN COORDS</name>
        <cre_id>CNE/PL/693/EXP/ES/2026</cre_id>
        <location><x></x><y></y></location>
      </place>
    </places>
    """
    coords = parse_official_places_xml(xml_sample)
    assert set(coords.keys()) == {"PL/10156/EXP/ES/2015", "CNE/PL/2/EXP/ES/2025"}
    assert coords["PL/10156/EXP/ES/2015"] == {"latitud": 29.17866, "longitud": -110.8879}


def test_mexico_coordinate_bounds():
    assert es_coordenada_valida_mx(29.0729, -110.9559) is True
    assert es_coordenada_valida_mx(19.4326, -99.1332) is True
    assert es_coordenada_valida_mx(2272.49, -355773.1) is False
    assert es_coordenada_valida_mx(0.0, 0.0) is False
    assert es_coordenada_valida_mx(None, -100.0) is False
    assert es_coordenada_valida_mx("nan", -100.0) is False


def test_price_outlier_guard():
    assert limpiar_precio_mxn(23.89) == 23.89
    assert limpiar_precio_mxn("25.491") == 25.49
    assert limpiar_precio_mxn(0.0) is None
    assert limpiar_precio_mxn(-22.5) is None
    assert limpiar_precio_mxn(2399.0) is None
    assert limpiar_precio_mxn(None) is None


def test_transform_deduplicates_permits_strips_control_chars_and_handles_unaccented_diesel():
    raw_cne = {
        "Value": [
            {
                "Numero": "pl / 100 / exp / es / 2015 ",
                "Nombre": "SERVICIO\x00   NORTE\t",
                "Direccion": "AV. REFORMA\n 10",
                "SubProducto": "Regular (menor a 91 octanos)",
                "PrecioVigente": 23.45,
            },
            {
                "Numero": "PL/100/EXP/ES/2015",
                "Nombre": "SERVICIO NORTE S.A.",
                "Direccion": "AV. REFORMA 10 COL. CENTRO",
                "SubProducto": "Diesel Automotriz",
                "PrecioVigente": 25.10,
            },
            {
                "Numero": "PL/100/EXP/ES/2015",
                "Nombre": "SERVICIO NORTE",
                "Direccion": "AV. REFORMA 10",
                "SubProducto": "Premium (mayor o igual a 91 octanos)",
                "PrecioVigente": 2499.0,
            },
            {
                "Numero": "PL/999/EXP/ES/2020",
                "Nombre": "ESTACION FANTASMA",
                "Direccion": "SIN DATOS",
                "SubProducto": "Diésel",
                "PrecioVigente": 0.0,
            },
            "malformed_non_dict_item",
        ]
    }

    rows = transform_gas_prices("Sonora", "Hermosillo", 26, "030", raw_data=raw_cne)
    assert len(rows) == 1
    st = rows[0]
    assert st["numero"] == "PL/100/EXP/ES/2015"
    assert st["nombre"] == "SERVICIO NORTE"
    assert st["direccion"] == "AV. REFORMA 10"
    assert st["magna"] == pytest.approx(23.45)
    assert st["diesel"] == pytest.approx(25.10)
    assert st["premium"] is None


def test_transform_empty_payload():
    assert transform_gas_prices("sonora", "hermosillo", 26, "030", raw_data={"Value": []}) == []
    assert transform_gas_prices("sonora", "hermosillo", 26, "030", raw_data={}) == []


def test_scrape_station_rejects_corrupted_coordinates(monkeypatch):
    bad_html = """
    <html><body>
      <ul><li><strong>Permiso:</strong> PL/20670/EXP/ES/2017</li></ul>
      <script>map.setView([2272.49, -355773.1], 15);</script>
    </body></html>
    """
    good_html = """
    <html><body>
      <ul><li><strong>Permiso:</strong> pl / 10156 / exp / es / 2015</li></ul>
      <script>map.setView([29.0892, -110.9613], 15);</script>
    </body></html>
    """

    class DummySession:
        def __init__(self, text):
            self.text = text

        def get(self, *args, **kwargs):
            return SimpleNamespace(
                text=self.text,
                status_code=200,
                raise_for_status=lambda: None,
            )

    monkeypatch.setattr(cre_gasolina, "_get_http_session", lambda: DummySession(bad_html))
    assert _scrape_station("https://example.com/estacion/bad") is None

    monkeypatch.setattr(cre_gasolina, "_get_http_session", lambda: DummySession(good_html))
    res = _scrape_station("https://example.com/estacion/good")
    assert res == {
        "permiso": "PL/10156/EXP/ES/2015",
        "latitud": 29.0892,
        "longitud": -110.9613,
    }
