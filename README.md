# Gasolina — Sina-OS

<div align="center">

_Free, open-source, 100% serverless Progressive Web App for real-time fuel price comparison across Mexico._

**Data Pipeline & Scraping**

![Python](https://img.shields.io/badge/Python%203.12+-3776AB?style=flat-square&logo=python&logoColor=white)
![BeautifulSoup](https://img.shields.io/badge/BeautifulSoup4-4B8BBE?style=flat-square)
![Requests](https://img.shields.io/badge/Requests-2CA5E0?style=flat-square)
![Pandas](https://img.shields.io/badge/Pandas-150458?style=flat-square&logo=pandas&logoColor=white)
![Apache Arrow](https://img.shields.io/badge/Apache%20Parquet-E34F26?style=flat-square&logo=apache&logoColor=white)
![uv](https://img.shields.io/badge/uv-DE5FE9?style=flat-square&logo=uv&logoColor=white)

**Frontend & Mapping (PWA)**

![Preact](https://img.shields.io/badge/Preact-673AB8?style=flat-square&logo=preact&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS%20v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Leaflet](https://img.shields.io/badge/Leaflet.js-199900?style=flat-square&logo=leaflet&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Installable-5A0FC8?style=flat-square&logo=pwa&logoColor=white)

**Infrastructure & Community**

![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-222222?style=flat-square&logo=githubpages&logoColor=white)
![Serverless](https://img.shields.io/badge/Architecture-100%25%20Serverless-009688?style=flat-square)
![License MIT](https://img.shields.io/badge/License-MIT-2ea44f?style=flat-square)

</div>

---

## Overview

**Gasolina** is one of the flagship open-source products under **[Sina-OS](https://github.com/Sina-OS)** — an organization dedicated to building practical, open-source software for everyday citizens and communities.

Originally conceived inside the monolithic `sina` repository, **Gasolina** now lives in its own focused repository with a strict **100% serverless architecture**:

- **Zero active backend or database costs:** Scheduled **GitHub Actions** jobs fetch daily official **Magna**, **Premium**, and **Diesel** prices from Mexico's **CNE / CRE** endpoints, join them against **11,023 pre-geocoded gas stations** stored in compressed Apache Parquet seeds, and publish lightweight static `.json` files to **GitHub Pages**.
- **Installable Mobile-First PWA:** Drivers and families can install **Gasolina** directly from Safari (iOS) or Chrome (Android) onto their home screen, inspect color-coded price markers on an interactive **Leaflet** map, calculate fill-up savings, and locate nearby stations via Haversine distance.

> Full architectural goals, data contracts, and the phased engineering roadmap live in **[SPEC.md](SPEC.md)**.

---

## Current Status (`transition-to-Sina`)

| Component | Status | Notes |
| :--- | :--- | :--- |
| **CRE / CNE Price Extractor** (`src/gasolina/scraping/`) | Extracted | Fetches & pivots Magna, Premium, and Diesel prices per permit (`numero`). |
| **Station Coordinate Scraper** (`src/gasolina/scraping/`) | Extracted | BeautifulSoup scraper for station permits & coordinates when refreshing seeds. |
| **National Seed Datasets** (`datos/seeds/`) | Extracted | `catalogo_municipios.json` (32 states, 2,476 municipalities) + `ubicaciones_gasolineras.parquet` (11,023 stations). |
| **Static JSON Merger** (`src/gasolina/pipeline/seeds.py`) | Ready | Joins live CRE prices with Parquet coordinates and exports static JSON payloads. |
| **3-Panel Interactive Map UI** (`app/`) | Extracted | Modular TSX + Tailwind v4 + Leaflet map, Top-10 ranking, fuel calculator, nearby stations, and dark mode. |
| **Preact Swap + PWA Service Worker** | Planned | Phase 2 & Phase 3 in [SPEC.md](SPEC.md). |
| **GitHub Actions Cron + GitHub Pages Deploy** | Planned | Phase 4 in [SPEC.md](SPEC.md). |

---

## Repository Structure

```text
gasolina/
├── app/                              # Frontend application (transitioning to Preact + Vite PWA)
│   ├── public/                       # Static brand assets (icons, manifest targets)
│   └── src/
│       ├── components/               # Reusable UI primitives, KPI cards, ranking tables, theme toggle
│       ├── features/gasolina/        # GasolinaPage, StationMap (Leaflet), FuelCalculator, NearbyList
│       ├── hooks/                    # Municipality catalog, URL/localStorage location sync, geolocation
│       ├── lib/                      # Haversine math, price quantile categorization, static JSON client
│       └── styles/                   # Tailwind CSS v4 tokens ("Calypte costae" light & dark theme)
├── datos/
│   └── seeds/                        # Versioned national seeds (~390 KB total)
│       ├── catalogo_municipios.json  # 32 states & 2,476 municipalities mapped to CNE IDs
│       └── ubicaciones_gasolineras.parquet # 11,023 geocoded CRE station permits (zstd)
├── src/gasolina/
│   ├── config/                       # Paths, CNE endpoints, America/Mexico_City timezone helpers
│   ├── scraping/                     # cre_gasolina.py (REST price fetcher + BS4 coordinate scraper)
│   └── pipeline/                     # seeds.py (in-memory Arrow join -> static JSON exporter)
├── tests/                            # Pytest suite verifying seed integrity & coordinate merging
├── .env.example                      # Pipeline environment template
├── pyproject.toml                    # Python >= 3.12 package & dependencies (uv)
└── SPEC.md                           # Architecture & phased product roadmap
```

---

## Quickstart

### Prerequisites

- **Python 3.12+** with **[uv](https://docs.astral.sh/uv/)**
- **Node.js 20+** and **npm**

### 1. Run the Data Pipeline & Tests

```bash
# Install Python dependencies
uv sync

# Run seed integrity & merge tests
uv run python -m pytest tests/ -q

# Generate static catalog + municipality JSON locally (example: Hermosillo, Sonora)
uv run python -c "from gasolina.pipeline.seeds import exportar_catalogo_estatico, exportar_municipio_estatico; exportar_catalogo_estatico(); exportar_municipio_estatico('sonora', 'hermosillo')"
```

### 2. Run the Frontend Locally

```bash
cd app
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## Git Workflow & Contributing

All changes follow a strict branch-based workflow (never committing directly to `main`):

- `feat/<slug>` — New roadmap deliverables (e.g., `feat/preact-migration`, `feat/pwa-manifest`)
- `fix/<slug>` — Bug fixes in scraping, coordinate matching, or UI rendering
- `chore/<slug>` / `ci/<slug>` — GitHub Actions cron pipelines, linting, dependency updates
- `docs/<slug>` — Documentation and specification updates

Before opening a Pull Request into `main`, ensure both `uv run python -m pytest tests/ -q` and `npm --prefix app run build` pass cleanly.

---

## License

Released under the [MIT License](LICENSE) — built with care by **[Sina-OS](https://github.com/Sina-OS)**.
