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

Split from the original `sina` monolith into a dedicated repository, **Gasolina** runs on a **100% serverless architecture**:

- **Zero active backend or database costs:** Scheduled **GitHub Actions** jobs fetch daily official **Magna**, **Premium**, and **Diesel** prices from Mexico's **CNE / CRE** endpoints, automatically cross-reference **14,963 official government-declared permit coordinates** (`Acuerdo A/041/2018` XML + compressed Apache Parquet seed), and publish lightweight static `.json` files to **GitHub Pages**.
- **Ultra-Light Installable PWA (~30 KB gzipped):** Built with **Preact**, **Tailwind CSS v4**, and native **Leaflet.js**, drivers can install **Gasolina** directly from Safari (iOS) or Chrome (Android) onto their home screen, search any Mexican municipality in one tap, inspect live natural botanical-green price capsules (`$22.89`) with smooth zoom-only AABB pill ungrouping, compare up to 4 stations ranked `#1`–`#4` by price with chained map taps, calculate real-time fill-up & monthly savings, and launch routes in **Google Maps, Waze, or Apple Maps**.

> Full architectural details, data contracts, legacy bug fixes, and production criteria live in **[SPEC.md](SPEC.md)**.

---

## Project Status

| Area | Status | Details |
| :--- | :--- | :--- |
| **Static Batch Pipeline CLI** (`gasolina.pipeline.build`) | Ready | Live Official CRE/CNE XML sync (14,963 permits incl. `CNE/PL/...`), CNE price ETL, spatial outlier guard, stale fallback, `meta.json` & `municipios_bbox.json`. |
| **Official Seed Sync CLI** (`gasolina.pipeline.refresh_coords`) | Ready | Syncs official government XML coordinates + CNE municipal tags + Nominatim fallback into `ubicaciones_gasolineras.parquet`. |
| **Pure Preact + Native Leaflet UI** (`app/`) | V1 Complete | **~30 KB gzipped** main bundle + lazy-loaded `Leaflet` chunk; Map-first v1.4.2 workspace, bilingual `ES | EN`, Daltonismo-safe (CVD) botanical/sage palette, warm-beige semantic active pins, zoom-only AABB pill clustering (`maxZoom 16.25`), proportional `2/5 km` zoom, chained `#1`–`#4` comparison, and bi-directional tank calculator. |
| **Installable Offline PWA & SEO** (`vite-plugin-pwa`) | V1 Complete | `manifest.webmanifest`, `48x48`/`192x192`/`512x512` icons, Workbox `NetworkFirst` (3s timeout) JSON caching, 1-tap offline `Ubicación` municipality auto-inference (`<= 50 km`), Google Search Console verification, `Sina Gasolina` Schema.org `WebSite` + `WebApplication` JSON-LD, `robots.txt` & `sitemap.xml`. |
| **GitHub Actions CI/CD & Cron** (`.github/workflows/`) | Live | `ci.yml` (Ruff + Pytest + TS + 60 KB bundle gate), `daily-prices.yml` (4 daily CNE cuts -> decoupled `build` + `deploy` to GitHub Pages), `refresh-coordinates.yml` (weekly Sunday seed sync). |

---

## Repository Structure

```text
gasolina/
├── .github/workflows/
│   ├── ci.yml                        # PR & push gate: Ruff + Pytest + TS + 60 KB bundle check
│   ├── daily-prices.yml              # Every 6h (00:42/06:42/12:42/18:42 MX) -> decoupled build + Pages deploy
│   └── refresh-coordinates.yml       # Weekly Sunday auto-sync of new CNE/CRE permits into Parquet seed
├── app/                              # Pure Preact + Vite + Tailwind CSS v4 + Leaflet PWA
│   ├── public/                       # SVG mark, PWA icons, robots.txt, sitemap.xml & Search Console HTML
│   └── src/
│       ├── components/               # Freshness badge, theme toggle, PWA offline banner & install CTA
│       ├── features/gasolina/        # Map-first v1.2 UI, FuelDropdown, ComparisonPanel, FuelCalculator, LocationPickerModal, StationMap, RouteLinks
│       ├── hooks/                    # URL search params, recent locations, cached JSON query & catalog hooks
│       ├── lib/                      # Haversine math, offline GPS bbox resolver, ES/EN i18n, MAD price quantiles, static client
│       └── styles/                   # Tailwind CSS v4 tokens ("Calypte costae" light & dark theme)
├── datos/seeds/                      # Versioned national seeds (~390 KB total)
│   ├── catalogo_municipios.json      # 32 states & 2,476 municipalities mapped to CNE IDs
│   └── ubicaciones_gasolineras.parquet # 14,963 official CRE/CNE permit coordinates in Mexico (zstd)
├── src/gasolina/
│   ├── config/                       # Paths, CNE endpoints, America/Mexico_City timezone helpers
│   ├── scraping/                     # cre_gasolina.py (hardened CNE extractor + BS4 + Nominatim fallback)
│   └── pipeline/                     # seeds.py, build.py (batch CLI), refresh_coords.py (seed updater)
├── tests/                            # Pytest suite (seeds, CNE edge cases, stale preservation & CLI)
├── pyproject.toml                    # Python >= 3.12 package & dependencies (uv)
└── SPEC.md                           # Architecture, contracts & completed roadmap
```

---

## Quickstart

### Prerequisites

- **Python 3.12+** with **[uv](https://docs.astral.sh/uv/)**
- **Node.js 20+** and **npm**

### 1. Run Pipeline Tests & Generate Local Static Data

```bash
# Install Python dependencies
uv sync

# Run unit & seed integrity tests
uv run pytest tests/ -v

# Fetch live CNE prices + indexes directly into app/public/data for local testing (e.g. Hermosillo)
uv run python -m gasolina.pipeline.build --estado sonora --municipio hermosillo --output app/public/data
```

### 2. Run or Build the Preact PWA

```bash
cd app
npm install
npm run dev                 # Dev server at http://localhost:5173

# Production build (GitHub Pages /gasolina/ base path)
GITHUB_PAGES=true npm run build
```

---

## Git Workflow & Contributing

All changes follow a branch-based workflow (`main` remains stable and deployable at all times):

- `feat/<slug>` — New features and UX enhancements
- `fix/<slug>` — Bug fixes in scraping, coordinate matching, or UI rendering
- `chore/<slug>` / `ci/<slug>` — Automated seed updates, workflows, dependency maintenance
- `docs/<slug>` — Documentation and specification updates

Before opening a Pull Request into `main`, ensure `uv run ruff check src/ tests/`, `uv run pytest tests/ -q`, and `npm --prefix app run build` pass cleanly.

---

## License

Released under the [MIT License](LICENSE) — built with care by **[Sina-OS](https://github.com/Sina-OS)**.
