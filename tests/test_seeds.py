"""Tests for Gasolina seed datasets, spatial outlier guards, and static exporters."""
import json
import struct
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from gasolina.config.paths import (
    BASE_DIR,
    CATALOGO_MUNICIPIOS_PATH,
    UBICACIONES_GASOLINERAS_PARQUET_PATH,
)
from gasolina.pipeline import refresh_coords
from gasolina.pipeline.seeds import (
    cargar_catalogo_municipios,
    cargar_ubicaciones_gasolineras,
    exportar_catalogo_estatico,
    exportar_municipios_bbox,
    filtrar_puntos_coherentes_municipio,
    fusionar_precios_y_ubicaciones,
    obtener_ids_municipio,
    ruta_json_municipio,
)
from gasolina.scraping.cre_gasolina import es_coordenada_valida_mx, slugify


def test_seed_files_exist_have_official_coverage_and_zero_spatial_outliers():
    assert CATALOGO_MUNICIPIOS_PATH.exists(), "Missing catalogo_municipios.json"
    assert UBICACIONES_GASOLINERAS_PARQUET_PATH.exists(), "Missing ubicaciones_gasolineras.parquet"

    catalogo = cargar_catalogo_municipios()
    assert len(catalogo) == 32

    tabla = pq.read_table(UBICACIONES_GASOLINERAS_PARQUET_PATH)
    assert tabla.num_rows >= 14_900
    assert set(tabla.schema.names) >= {"numero", "estado", "municipio", "latitud", "longitud"}

    rows = tabla.to_pylist()
    permits = {r["numero"] for r in rows}
    assert "PL/10156/EXP/ES/2015" in permits
    assert "PL/20670/EXP/ES/2017" in permits
    assert any(p.startswith("CNE/PL/") for p in permits)

    por_mun: dict[tuple[str, str], list[tuple[str, float, float]]] = {}
    for row in rows:
        assert es_coordenada_valida_mx(row["latitud"], row["longitud"]), (
            f"Out-of-bounds coordinate in seed: {row}"
        )
        if row["estado"] and row["municipio"]:
            por_mun.setdefault((row["estado"], row["municipio"]), []).append(
                (row["numero"], float(row["latitud"]), float(row["longitud"]))
            )

    # Verify zero legacy cross-state municipal outliers remain in the seed
    for (est, mun), pts in por_mun.items():
        coherentes = filtrar_puntos_coherentes_municipio(pts)
        assert len(coherentes) == len(pts), f"Spatial outlier found in {est}/{mun}"


def test_obtener_ids_hermosillo():
    assert obtener_ids_municipio("sonora", "hermosillo") == (26, "030")
    assert obtener_ids_municipio("SONORA", "Hermosillo") == (26, "030")
    assert obtener_ids_municipio("sonora", "municipio-inexistente") is None


def test_slugify_and_partition_path(tmp_path: Path):
    assert slugify("Baja California Sur") == "baja-california-sur"
    assert slugify("Álvaro Obregón") == "alvaro-obregon"
    p = ruta_json_municipio(tmp_path, "Baja California Sur", "La Paz")
    assert p == tmp_path / "gasolina" / "baja-california-sur" / "la-paz.json"


def test_spatial_outlier_guard_nulls_rogue_pin_but_keeps_station_prices():
    ubicaciones = {
        "PL/1/EXP/ES/2015": {"latitud": 29.0800, "longitud": -110.9500},
        "PL/2/EXP/ES/2015": {"latitud": 29.0950, "longitud": -110.9600},
        "PL/3/EXP/ES/2015": {"latitud": 29.0700, "longitud": -110.9400},
        # Rogue pin in Chiapas (~2,480 km away) declared for a Hermosillo station
        "PL/ROGUE/EXP/ES/2015": {"latitud": 14.8950, "longitud": -92.2636},
    }
    precios = [
        {"numero": k, "nombre": k, "direccion": "HMO", "magna": 23.50, "premium": None, "diesel": None, "fecha_extraccion": "2026-12-05T08:00:00-06:00"}
        for k in ubicaciones
    ]
    merged = fusionar_precios_y_ubicaciones(precios, ubicaciones)
    por_num = {m["numero"]: m for m in merged}

    assert len(por_num) == 4
    assert por_num["PL/1/EXP/ES/2015"]["latitud"] == pytest.approx(29.08)
    # Rogue station keeps its price for KPIs/Ranking/Calculator, but pin is suppressed
    assert por_num["PL/ROGUE/EXP/ES/2015"]["magna"] == pytest.approx(23.50)
    assert por_num["PL/ROGUE/EXP/ES/2015"]["latitud"] is None
    assert por_num["PL/ROGUE/EXP/ES/2015"]["longitud"] is None


def test_coordinate_merge_discards_corrupted_coords_and_exports_bbox(tmp_path: Path):
    sample_parquet = tmp_path / "gasolineras.parquet"
    pq.write_table(
        pa.Table.from_pylist([
            {
                "numero": "PL/10156/EXP/ES/2015",
                "estado": "sonora",
                "municipio": "hermosillo",
                "latitud": 29.17866,
                "longitud": -110.8879,
            },
            {
                "numero": "PL/BAD/EXP/ES/2017",
                "estado": "sonora",
                "municipio": "hermosillo",
                "latitud": 2272.49,
                "longitud": -355773.1,
            },
        ]),
        sample_parquet,
    )

    ubicaciones = cargar_ubicaciones_gasolineras(parquet_path=sample_parquet)
    assert "PL/10156/EXP/ES/2015" in ubicaciones
    assert "PL/BAD/EXP/ES/2017" not in ubicaciones

    cat_file = exportar_catalogo_estatico(output_dir=tmp_path)
    bbox_file = exportar_municipios_bbox(output_dir=tmp_path, parquet_path=sample_parquet)
    assert cat_file.exists()
    bbox_data = json.loads(bbox_file.read_text(encoding="utf-8"))
    assert len(bbox_data["municipios"]) == 1
    assert bbox_data["municipios"][0][:2] == ["sonora", "hermosillo"]


def test_refresh_coords_adds_new_station_and_rejects_cross_state_nominatim(
    tmp_path: Path, monkeypatch
):
    pq_path = tmp_path / "ubicaciones.parquet"
    pq.write_table(
        pa.Table.from_pylist([
            {
                "numero": "PL/1/EXP/ES/2015",
                "estado": "sonora",
                "municipio": "hermosillo",
                "latitud": 29.0800,
                "longitud": -110.9500,
            },
            {
                "numero": "PL/2/EXP/ES/2015",
                "estado": "sonora",
                "municipio": "hermosillo",
                "latitud": 29.0950,
                "longitud": -110.9600,
            },
        ]),
        pq_path,
    )

    data_dir = tmp_path / "public"
    mun_json = ruta_json_municipio(data_dir, "sonora", "hermosillo")
    mun_json.parent.mkdir(parents=True, exist_ok=True)
    mun_json.write_text(
        json.dumps({
            "status": "ok",
            "estado": "sonora",
            "municipio": "hermosillo",
            "datos": [
                {"numero": "PL/1/EXP/ES/2015", "direccion": "BLVD KINO 1"},
                {"numero": "PL/2/EXP/ES/2015", "direccion": "BLVD KINO 2"},
                # Newly built 2027 station discovered in CNE prices
                {"numero": "CNE/PL/777/EXP/ES/2027", "direccion": "BLVD COLOSIO 500"},
                # Newly built station where Nominatim returns a wrong-state match
                {"numero": "CNE/PL/888/EXP/ES/2027", "direccion": "AV JUAREZ 10"},
            ],
        }),
        encoding="utf-8",
    )

    monkeypatch.setattr(refresh_coords, "scrape_municipio", lambda *a, **kw: [])
    monkeypatch.setattr(refresh_coords.time, "sleep", lambda *a: None)
    monkeypatch.setattr(
        refresh_coords,
        "geocode_address_nominatim",
        lambda direccion, mun, est: (
            (29.0880, -110.9550) if "COLOSIO" in direccion else (19.4326, -99.1332)
        ),
    )

    res = refresh_coords.refrescar_coordenadas_faltantes(
        data_dir=data_dir,
        parquet_path=pq_path,
        usar_xml_oficial=False,
        usar_nominatim=True,
    )
    assert res["nuevos_fallback"] == 1
    assert res["total_semilla"] == 3

    saved = {r["numero"]: r for r in pq.read_table(pq_path).to_pylist()}
    assert "CNE/PL/777/EXP/ES/2027" in saved
    assert "CNE/PL/888/EXP/ES/2027" not in saved


def test_refresh_coords_survives_official_xml_outage(tmp_path: Path, monkeypatch):
    pq_path = tmp_path / "ubicaciones.parquet"
    pq.write_table(
        pa.Table.from_pylist([
            {
                "numero": "PL/10156/EXP/ES/2015",
                "estado": "sonora",
                "municipio": "hermosillo",
                "latitud": 29.17866,
                "longitud": -110.8879,
            }
        ]),
        pq_path,
    )

    def _boom():
        raise ConnectionError("Azure XML endpoint 503")

    monkeypatch.setattr(refresh_coords, "fetch_official_places_coords", _boom)
    res = refresh_coords.refrescar_coordenadas_faltantes(
        data_dir=tmp_path / "empty_public",
        parquet_path=pq_path,
        usar_xml_oficial=True,
        usar_nominatim=False,
    )
    assert res["total_semilla"] == 1
    assert res["nuevos_xml_oficial"] == 0


def test_daily_prices_workflow_decouples_build_and_deploy_jobs():
    wf_path = BASE_DIR / ".github" / "workflows" / "daily-prices.yml"
    content = wf_path.read_text(encoding="utf-8")
    assert "  build:\n" in content
    assert "  deploy:\n" in content
    assert "needs: build" in content
    assert "actions/upload-pages-artifact@v4" in content
    assert "actions/deploy-pages@v5" in content


def test_v1_favicon_and_search_identity_assets():
    fav_path = BASE_DIR / "app" / "public" / "favicon-48x48.png"
    assert fav_path.exists(), "favicon-48x48.png must exist in app/public/"
    raw = fav_path.read_bytes()
    assert raw[:8] == b"\x89PNG\r\n\x1a\n"
    width, height = struct.unpack(">II", raw[16:24])
    assert (width, height) == (48, 48)

    html = (BASE_DIR / "app" / "index.html").read_text(encoding="utf-8")
    assert "favicon-48x48.png" in html
    assert "google-site-verification" in html
    assert '"@type": "WebSite"' in html
    assert "Sina Gasolina" in html


