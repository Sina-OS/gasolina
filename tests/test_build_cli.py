"""Unit tests for Phase 1 batch builder CLI, meta.json, and stale preservation."""
from datetime import datetime, timedelta, timezone
import json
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
                    "onavas": {"id": "044"},
                },
            }
        }),
        encoding="utf-8",
    )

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
        ]),
        pq_path,
    )
    return cat_path, pq_path


def test_build_generates_meta_and_preserves_stale_on_cne_outage(tmp_path: Path):
    cat_path, pq_path = _crear_semillas_minimas(tmp_path)
    out_dir = tmp_path / "public"

    # Pre-seed Cajeme with a 2-day-old static JSON so we can verify stale fallback when CNE fails
    cajeme_file = ruta_json_municipio(out_dir, "sonora", "cajeme")
    cajeme_file.parent.mkdir(parents=True, exist_ok=True)
    hace_dos_dias = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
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
                    "fecha_extraccion": datetime.now(timezone.utc).isoformat(),
                }
            ]
        if municipio == "cajeme":
            raise ConnectionError("CNE 503 Service Unavailable")
        return []  # onavas -> empty

    resumen = ejecutar_build(
        output_dir=out_dir,
        estado="sonora",
        workers=2,
        delay_s=0.0,
        catalogo_path=cat_path,
        parquet_path=pq_path,
        fetch_fn=fake_fetch,
    )

    assert resumen["actualizados"] == 1
    assert resumen["preservados_stale"] == 1
    assert resumen["vacios"] == 1
    assert resumen["municipios_activos"] == 2

    # Verify Cajeme was preserved and downgraded to `cache_vencido`
    cajeme_after = json.loads(cajeme_file.read_text(encoding="utf-8"))
    assert cajeme_after["fuente"] == "cache_vencido"
    assert cajeme_after["total"] == 1

    # Verify Hermosillo has fresh coordinates attached
    hmo_file = ruta_json_municipio(out_dir, "sonora", "hermosillo")
    hmo_data = json.loads(hmo_file.read_text(encoding="utf-8"))
    assert hmo_data["fuente"] == "static"
    assert hmo_data["datos"][0]["latitud"] == pytest.approx(29.08)

    # Verify meta.json excludes empty Onavas and includes Hermosillo + Cajeme
    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["activos"] == {"sonora": ["cajeme", "hermosillo"]}
    assert meta["total_estaciones"] == 2
