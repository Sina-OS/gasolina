"""Tests for Gasolina seed datasets and in-memory coordinate merging."""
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
    fusionar_precios_y_ubicaciones,
    obtener_ids_municipio,
)


def test_seed_files_exist_and_match_schema():
    assert CATALOGO_MUNICIPIOS_PATH.exists(), "Missing catalogo_municipios.json in datos/seeds/"
    assert UBICACIONES_GASOLINERAS_PARQUET_PATH.exists(), "Missing ubicaciones_gasolineras.parquet in datos/seeds/"

    catalogo = cargar_catalogo_municipios()
    assert len(catalogo) == 32

    meta_gas = pq.read_metadata(UBICACIONES_GASOLINERAS_PARQUET_PATH)
    assert meta_gas.num_rows == 11_023
    schema_gas = pq.read_schema(UBICACIONES_GASOLINERAS_PARQUET_PATH)
    assert set(schema_gas.names) >= {"numero", "estado", "municipio", "latitud", "longitud"}


def test_obtener_ids_hermosillo():
    ids = obtener_ids_municipio("sonora", "hermosillo")
    assert ids == (26, "030")


def test_coordinate_merge_and_static_catalog_export(tmp_path: Path):
    sample_parquet = tmp_path / "gasolineras.parquet"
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
        sample_parquet,
    )

    ubicaciones = cargar_ubicaciones_gasolineras(
        estado="sonora", municipio="hermosillo", parquet_path=sample_parquet
    )
    precios = [
        {
            "numero": "PL/10156/EXP/ES/2015",
            "nombre": "ESTACION PRUEBA",
            "direccion": "BLVD KINO 100",
            "magna": 23.99,
            "premium": 25.49,
            "diesel": None,
            "fecha_extraccion": "2026-12-03T08:00:00-06:00",
        }
    ]
    merged = fusionar_precios_y_ubicaciones(precios, ubicaciones)
    assert len(merged) == 1
    assert merged[0]["magna"] == pytest.approx(23.99)
    assert merged[0]["latitud"] == pytest.approx(29.17866)
    assert merged[0]["longitud"] == pytest.approx(-110.8879)

    cat_file = exportar_catalogo_estatico(output_dir=tmp_path)
    assert cat_file.exists()
