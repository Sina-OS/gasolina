"""Tests for Gasolina seed datasets, coordinate validation, and static exporters."""
import json
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from gasolina.config.paths import (
    CATALOGO_MUNICIPIOS_PATH,
    UBICACIONES_GASOLINERAS_PARQUET_PATH,
)
from gasolina.pipeline.seeds import (
    cargar_catalogo_municipios,
    cargar_ubicaciones_gasolineras,
    exportar_catalogo_estatico,
    exportar_municipios_bbox,
    fusionar_precios_y_ubicaciones,
    obtener_ids_municipio,
    ruta_json_municipio,
)
from gasolina.scraping.cre_gasolina import es_coordenada_valida_mx, slugify


def test_seed_files_exist_and_all_coordinates_within_mexico():
    assert CATALOGO_MUNICIPIOS_PATH.exists(), "Missing catalogo_municipios.json"
    assert UBICACIONES_GASOLINERAS_PARQUET_PATH.exists(), "Missing ubicaciones_gasolineras.parquet"

    catalogo = cargar_catalogo_municipios()
    assert len(catalogo) == 32

    tabla = pq.read_table(UBICACIONES_GASOLINERAS_PARQUET_PATH)
    assert tabla.num_rows >= 11_000
    assert set(tabla.schema.names) >= {"numero", "estado", "municipio", "latitud", "longitud"}

    # Every single row in the seed Parquet must fall strictly within Mexico's geographic bounds
    for row in tabla.to_pylist():
        assert es_coordenada_valida_mx(row["latitud"], row["longitud"]), (
            f"Out-of-bounds coordinate in seed: {row}"
        )


def test_obtener_ids_hermosillo():
    assert obtener_ids_municipio("sonora", "hermosillo") == (26, "030")
    assert obtener_ids_municipio("SONORA", "Hermosillo") == (26, "030")
    assert obtener_ids_municipio("sonora", "municipio-inexistente") is None


def test_slugify_and_partition_path(tmp_path: Path):
    assert slugify("Baja California Sur") == "baja-california-sur"
    assert slugify("Álvaro Obregón") == "alvaro-obregon"
    p = ruta_json_municipio(tmp_path, "Baja California Sur", "La Paz")
    assert p == tmp_path / "gasolina" / "baja-california-sur" / "la-paz.json"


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
                "numero": "PL/20670/EXP/ES/2017",
                "estado": "sonora",
                "municipio": "hermosillo",
                "latitud": 2272.49,
                "longitud": -355773.1,
            },
        ]),
        sample_parquet,
    )

    ubicaciones = cargar_ubicaciones_gasolineras(
        estado="sonora", municipio="hermosillo", parquet_path=sample_parquet
    )
    assert "PL/10156/EXP/ES/2015" in ubicaciones
    assert "PL/20670/EXP/ES/2017" not in ubicaciones

    precios = [
        {
            "numero": "PL/10156/EXP/ES/2015",
            "nombre": "ESTACION VALIDA",
            "direccion": "BLVD KINO 100",
            "magna": 23.99,
            "premium": 25.49,
            "diesel": None,
            "fecha_extraccion": "2026-12-05T08:00:00-06:00",
        },
        {
            "numero": "PL/20670/EXP/ES/2017",
            "nombre": "ESTACION SIN COORDS VALIDAS",
            "direccion": "CENTRO",
            "magna": 22.99,
            "premium": None,
            "diesel": None,
            "fecha_extraccion": "2026-12-05T08:00:00-06:00",
        },
    ]
    merged = fusionar_precios_y_ubicaciones(precios, ubicaciones)
    assert len(merged) == 2
    assert merged[0]["latitud"] == pytest.approx(29.17866)
    assert merged[1]["latitud"] is None
    assert merged[1]["magna"] == pytest.approx(22.99)

    cat_file = exportar_catalogo_estatico(output_dir=tmp_path)
    bbox_file = exportar_municipios_bbox(output_dir=tmp_path, parquet_path=sample_parquet)
    assert cat_file.exists()
    bbox_data = json.loads(bbox_file.read_text(encoding="utf-8"))
    assert len(bbox_data["municipios"]) == 1
    assert bbox_data["municipios"][0][:2] == ["sonora", "hermosillo"]
