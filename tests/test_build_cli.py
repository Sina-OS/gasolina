"""Unit tests for Phase 1 batch builder CLI, meta.json, bbox enrichment, and stale fallback."""
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from gasolina.pipeline.build import ejecutar_build
from gasolina.pipeline.seeds import ruta_json_municipio


def _crear_semillas_minimas(tmp_path: Path) -> tuple[Path, Path]:
    cat_path = tmp_path / "catalogo.json"
    cat_path.write_text(
        json.dumps({
            "sonora": {
                "id": 26,
                "municipios": {
                    "hermosillo": {"id": "030"},
                    "cajeme": {"id": "018"},
                    "navojoa": {"id": "042"},
                    "onavas": {"id": "044"},
                },
            }
        }),
        encoding="utf-8",
    )

    # Notice `navojoa` permit has empty estado/municipio in seed (like newly ingested XML permits!)
    pq_path = tmp_path / "ubicaciones.parquet"
    pq.write_table(
        pa.Table.from_pylist([
            {
                "numero": "PL/1/EXP/ES/2015",
                "estado": "sonora",
                "municipio": "hermosillo",
                "latitud": 29.08,
                "longitud": -110.95,
            },
            {
                "numero": "PL/2/EXP/ES/2015",
                "estado": "sonora",
                "municipio": "cajeme",
                "latitud": 27.48,
                "longitud": -109.93,
            },
            {
                "numero": "CNE/PL/99/EXP/ES/2026",
                "estado": "",
                "municipio": "",
                "latitud": 27.07,
                "longitud": -109.44,
            },
        ]),
        pq_path,
    )
    return cat_path, pq_path


def test_build_matches_untagged_official_xml_permits_and_preserves_stale(tmp_path: Path):
    cat_path, pq_path = _crear_semillas_minimas(tmp_path)
    out_dir = tmp_path / "public"

    cajeme_file = ruta_json_municipio(out_dir, "sonora", "cajeme")
    cajeme_file.parent.mkdir(parents=True, exist_ok=True)
    hace_dos_dias = (datetime.now(UTC) - timedelta(days=2)).isoformat()
    cajeme_file.write_text(
        json.dumps({
            "status": "ok",
            "fuente": "static",
            "fecha_datos": hace_dos_dias,
            "estado": "sonora",
            "municipio": "cajeme",
            "total": 1,
            "datos": [
                {
                    "numero": "PL/2/EXP/ES/2015",
                    "nombre": "ESTACION CAJEME",
                    "direccion": "CENTRO",
                    "magna": 23.50,
                    "premium": None,
                    "diesel": None,
                    "latitud": 27.48,
                    "longitud": -109.93,
                    "fecha_extraccion": hace_dos_dias,
                }
            ],
        }),
        encoding="utf-8",
    )

    def fake_fetch(estado: str, municipio: str, entidad_id: int, municipio_id: str):
        if municipio == "hermosillo":
            return [
                {
                    "numero": "PL/1/EXP/ES/2015",
                    "estado": "sonora",
                    "municipio": "hermosillo",
                    "nombre": "ESTACION HMO",
                    "direccion": "KINO",
                    "magna": 23.99,
                    "premium": 25.49,
                    "diesel": None,
                    "fecha_extraccion": datetime.now(UTC).isoformat(),
                }
            ]
        if municipio == "navojoa":
            return [
                {
                    "numero": "CNE/PL/99/EXP/ES/2026",
                    "estado": "sonora",
                    "municipio": "navojoa",
                    "nombre": "ESTACION NUEVA CNE NAVOJOA",
                    "direccion": "PESQUEIRA",
                    "magna": 24.10,
                    "premium": None,
                    "diesel": None,
                    "fecha_extraccion": datetime.now(UTC).isoformat(),
                }
            ]
        if municipio == "cajeme":
            raise ConnectionError("CNE 503 Service Unavailable")
        return []

    resumen = ejecutar_build(
        output_dir=out_dir,
        todos=True,
        sync_official_xml=False,
        workers=2,
        delay_s=0.0,
        catalogo_path=cat_path,
        parquet_path=pq_path,
        fetch_fn=fake_fetch,
    )

    assert resumen["actualizados"] == 2
    assert resumen["preservados_stale"] == 1
    assert resumen["vacios"] == 1
    assert resumen["municipios_activos"] == 3
    assert resumen["permisos_sin_coordenadas"] == 0

    # Verify untagged 2026 CNE/PL permit got its coordinate AND enriched municipios_bbox.json!
    nav_file = ruta_json_municipio(out_dir, "sonora", "navojoa")
    nav_data = json.loads(nav_file.read_text(encoding="utf-8"))
    assert nav_data["datos"][0]["latitud"] == pytest.approx(27.07)

    bbox_data = json.loads((out_dir / "municipios_bbox.json").read_text(encoding="utf-8"))
    bbox_muns = {item[1] for item in bbox_data["municipios"]}
    assert {"hermosillo", "cajeme", "navojoa"} <= bbox_muns

    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["activos"] == {"sonora": ["cajeme", "hermosillo", "navojoa"]}

    # Simulate `navojoa`'s only station closing permanently on a later run (CNE returns [])
    resumen_cierre = ejecutar_build(
        output_dir=out_dir,
        estado="sonora",
        municipio="navojoa",
        sync_official_xml=False,
        workers=1,
        delay_s=0.0,
        catalogo_path=cat_path,
        parquet_path=pq_path,
        fetch_fn=lambda *a: [],
    )
    assert resumen_cierre["vacios"] == 1
    assert not nav_file.exists(), "Retired 0-station municipality JSON must be removed"
    meta_post = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta_post["activos"] == {"sonora": ["cajeme", "hermosillo"]}

