"""Unit tests for CNE price normalization, outlier filtering, and BS4 scraping."""
from types import SimpleNamespace
import pytest

from gasolina.scraping import cre_gasolina
from gasolina.scraping.cre_gasolina import (
    _scrape_station,
    es_coordenada_valida_mx,
    limpiar_precio_mxn,
    transform_gas_prices,
)


def test_mexico_coordinate_bounds():
    assert es_coordenada_valida_mx(29.0729, -110.9559) is True   # Hermosillo
    assert es_coordenada_valida_mx(19.4326, -99.1332) is True    # CDMX
    assert es_coordenada_valida_mx(2272.49, -355773.1) is False  # Corrupted seed value
    assert es_coordenada_valida_mx(0.0, 0.0) is False            # Null island
    assert es_coordenada_valida_mx(None, -100.0) is False
    assert es_coordenada_valida_mx("nan", -100.0) is False


def test_price_outlier_guard():
    assert limpiar_precio_mxn(23.89) == 23.89
    assert limpiar_precio_mxn("25.491") == 25.49
    assert limpiar_precio_mxn(0.0) is None
    assert limpiar_precio_mxn(-22.5) is None
    assert limpiar_precio_mxn(2399.0) is None  # Missing decimal point typo
    assert limpiar_precio_mxn(None) is None


def test_transform_deduplicates_permits_and_handles_unaccented_diesel():
    raw_cne = {
        "Value": [
            {
                "Numero": "PL/100/EXP/ES/2015 ",
                "Nombre": "SERVICIO   NORTE",
                "Direccion": "AV. REFORMA 10",
                "SubProducto": "Regular (menor a 91 octanos)",
                "PrecioVigente": 23.45,
            },
            # Same permit with slightly different name/address + unaccented "Diesel"
            {
                "Numero": "PL/100/EXP/ES/2015",
                "Nombre": "SERVICIO NORTE S.A.",
                "Direccion": "AV. REFORMA 10 COL. CENTRO",
                "SubProducto": "Diesel Automotriz",
                "PrecioVigente": 25.10,
            },
            # Outlier typo on Premium ($2499 instead of $24.99) -> discarded to None, station kept
            {
                "Numero": "PL/100/EXP/ES/2015",
                "Nombre": "SERVICIO NORTE",
                "Direccion": "AV. REFORMA 10",
                "SubProducto": "Premium (mayor o igual a 91 octanos)",
                "PrecioVigente": 2499.0,
            },
            # Station with ONLY invalid price ($0.0) -> must be dropped completely
            {
                "Numero": "PL/999/EXP/ES/2020",
                "Nombre": "ESTACION FANTASMA",
                "Direccion": "SIN DATOS",
                "SubProducto": "Diésel",
                "PrecioVigente": 0.0,
            },
        ]
    }

    rows = transform_gas_prices("Sonora", "Hermosillo", 26, "030", raw_data=raw_cne)
    assert len(rows) == 1
    st = rows[0]
    assert st["numero"] == "PL/100/EXP/ES/2015"
    assert st["nombre"] == "SERVICIO NORTE"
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
      <ul><li><strong>Permiso:</strong> PL/10156/EXP/ES/2015</li></ul>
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
