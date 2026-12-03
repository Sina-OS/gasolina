"""Project directory and seed paths for Gasolina."""
from pathlib import Path


def find_project_root(start_path: Path, marker_file: str = "pyproject.toml") -> Path:
    current = start_path.resolve()
    while not (current / marker_file).exists() and current != current.parent:
        current = current.parent
    return current


BASE_DIR = find_project_root(Path(__file__))

DATA = BASE_DIR / "datos"
SEEDS_DATA = DATA / "seeds"
PUBLIC_DATA = DATA / "public"

CATALOGO_MUNICIPIOS_PATH = SEEDS_DATA / "catalogo_municipios.json"
UBICACIONES_GASOLINERAS_PARQUET_PATH = SEEDS_DATA / "ubicaciones_gasolineras.parquet"
