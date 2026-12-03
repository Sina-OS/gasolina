# SPEC.md — Gasolina (Sina-OS)

## Serverless Mexican Fuel Price Tracker & Progressive Web App

---

## 1. Vision, Purpose & Scope

**Gasolina** is a free, open-source civic tool under the **Sina-OS** ecosystem designed to help everyday drivers and households in Mexico find the most affordable **Magna (Regular)**, **Premium**, and **Diesel** stations near them.

### 1.1 Why a Dedicated Repository?

In the original `sina` monolith, fuel tracking shared a FastAPI server, PostgreSQL database, APScheduler worker, Google OAuth layer, supermarket scrapers, and local LLM containers. That coupling meant a simple public map required running and paying for persistent server infrastructure.

By splitting **Gasolina** into its own repository, we enforce a **100% serverless, zero-runtime-cost architecture**:
- Fuel prices change at most once per day.
- Station coordinates are nearly static (11,023 permits already geocoded in compressed Parquet).
- Pre-computing static `.json` files via **GitHub Actions** and serving them with an installable **Preact + Vite PWA** on **GitHub Pages** eliminates backend servers, databases, cold starts, and hosting bills permanently.

### 1.2 Explicit Non-Goals (Separation of Concerns)

To keep this repository clean, maintainable, and resilient:
- **No active backend server** (no FastAPI, Flask, Express, or runtime containers).
- **No operational database** (no PostgreSQL, SQLite, or MongoDB in production).
- **No AI / LLM / Vision dependencies** (those belong exclusively to [`Sina-OS/agent-widget`](https://github.com/Sina-OS/agent-widget)).
- **No user accounts, cookies, or tracking** — 100% public, privacy-preserving, client-side geolocation only.

---

## 2. Target Architecture

```
┌──────────────────────────────────────────────────────────────────────────┐
│                     GITHUB ACTIONS (Scheduled Cron)                      │
│               Daily at 06:00 America/Mexico_City (12:00 UTC)             │
│                                                                          │
│  1. Load `datos/seeds/catalogo_municipios.json` (32 states, 2,476 muns)  │
│  2. Load `datos/seeds/ubicaciones_gasolineras.parquet` (11,023 permits)  │
│  3. Fetch daily CNE/CRE prices (`cre_gasolina.py`) w/ retry & backoff    │
│  4. Join prices + coordinates on `numero` (CRE permit) via PyArrow       │
│  5. Emit partitioned static JSON + freshness manifest                    │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │ Deploy static artifacts
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                        GITHUB PAGES (Static CDN)                         │
│                                                                          │
│  /index.html · /manifest.webmanifest · /sw.js · /assets/*.js             │
│  /data/meta.json                                                         │
│  /data/catalogo.json                                                     │
│  /data/gasolina/<estado>/<municipio>.json   (~5 KB – 45 KB gzipped)      │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │ HTTPS (Stale-While-Revalidate)
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                  USER DEVICE (iOS / Android / Desktop)                   │
│             Preact + Vite PWA · Tailwind CSS v4 · Leaflet.js             │
│                                                                          │
│  • Installable to Home Screen (standalone PWA, offline app shell)        │
│  • Interactive OpenStreetMap + quantile price markers (Low / Mid / High) │
│  • Top-10 cheapest ranking + fill-up savings calculator                  │
│  • Client-side Haversine "Near Me" (2 km radius) — GPS stays on device   │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Data Pipeline & Contracts

### 3.1 Foundational Seed Layer (`datos/seeds/`)

| File | Records | Purpose |
| :--- | :---: | :--- |
| `catalogo_municipios.json` | 32 states, 2,476 municipalities | Maps normalized Mexican state and municipality names to official CNE `entidadId` and `municipioId` codes. |
| `ubicaciones_gasolineras.parquet` | 11,023 stations | Maps CRE permit string (`numero`, e.g., `PL/10156/EXP/ES/2015`) to `estado`, `municipio`, `latitud`, and `longitud` (`zstd` compressed, ~247 KB). |

### 3.2 Partitioned Static JSON Layout

Rather than shipping a single multi-megabyte national JSON file to mobile devices on cellular networks, the build pipeline partitions data by municipality:

1. **`/data/meta.json`** — Global build timestamp, total active stations, and list of `(estado, municipio)` pairs that currently have active CRE price reports (used to dynamically filter empty municipalities in UI selectors).
2. **`/data/catalogo.json`** — `{ "estados": { "<estado>": ["<municipio>", ...] } }`.
3. **`/data/gasolina/<estado>/<municipio>.json`** — Municipality payload adhering to `GasolinaResponse`:

```json
{
  "status": "ok",
  "fuente": "static",
  "fecha_datos": "2026-12-03T06:05:12-06:00",
  "estado": "sonora",
  "municipio": "hermosillo",
  "total": 168,
  "datos": [
    {
      "numero": "PL/10156/EXP/ES/2015",
      "nombre": "SERVICIO KINO S.A. DE C.V.",
      "direccion": "BLVD. FRANCISCO EUSEBIO KINO NO. 100",
      "magna": 23.89,
      "premium": 25.49,
      "diesel": 25.19,
      "latitud": 29.09876,
      "longitud": -110.95432,
      "fecha_extraccion": "2026-12-03T06:05:12-06:00"
    }
  ]
}
```

### 3.3 Resilience & Coordinate Refresh Strategy

- **Graceful CNE API Degradation:** If the government CNE endpoint fails or times out for a specific municipality during the daily cron run, the pipeline retains the previous day's static `.json` file and marks `fuente: "cache_vencido"` if older than 24 hours so the UI's `FreshnessBadge` informs the user transparently instead of breaking the page.
- **Unmapped Permit Geocoding (Monthly Maintenance Workflow):** When `transform_gas_prices()` encounters a new CRE permit `numero` missing from `ubicaciones_gasolineras.parquet`, a separate scheduled maintenance workflow runs `scrape_municipio()` (and Nominatim / Google Maps geocoding fallback on `direccion`) to append the new coordinates back into `ubicaciones_gasolineras.parquet` via automated PR.

---

## 4. Frontend & PWA Specification (`./app/`)

### 4.1 Core User Experience (Preserved from SINA v1)

1. **Cascading Autocomplete Selectors:** Fast keyboard-accessible state and municipality search, persisted in URL query parameters (`?estado=sonora&municipio=hermosillo`) and `localStorage`.
2. **Fuel Type Pills & KPI Summary:** Instant switching between **Magna**, **Premium**, and **Diesel**, displaying municipal **Average**, **Minimum**, **Maximum**, and **Station Count**.
3. **3-Panel Responsive Dashboard:**
   - **Left Rail:** Top-10 cheapest stations + **Nearby Stations** (`NearbyList`, 2 km Haversine radius when GPS or manual reference pin is active).
   - **Center Stage:** Lazy-loaded **Leaflet** map (`StationMap`) with memoized markers colored by local price quantiles (`Barato`, `Promedio`, `Caro`), category filter legend, GPS locate button, and manual reference pin mode.
   - **Right Rail:** **Fill-Up Savings Calculator** (`FuelCalculator` by pesos or liters, comparing cheapest/pinned base station vs. selected/most expensive station) + **Station Detail Card** with one-tap Google Maps directions.
4. **Editorial Design System & Dark Mode:** Warm desert neutrals and violet-magenta accents ("Calypte costae" palette) with zero-flash dark mode (`html.dark`) and inverted/dimmed dark map tiles.

### 4.2 Preact + Vite PWA Target

To optimize mobile load times on 3G/4G networks:
- **Preact Migration:** Swap `react` / `react-dom` for `preact` + `@preact/preset-vite` (aliasing `react` -> `preact/compat` so Leaflet bindings or lightweight custom Leaflet hooks compile cleanly under a **< 60 KB gzipped** JS budget).
- **Installable PWA (`vite-plugin-pwa`):**
  - `manifest.webmanifest` with `display: "standalone"`, `192x192` & `512x512` maskable icons, Apple touch icons (`apple-mobile-web-app-capable`), and Spanish (`es-MX`) metadata.
  - **Service Worker (Workbox):**
    - `CacheFirst` for hashed JS/CSS bundles and self-hosted variable fonts (`Fraunces`, `Public Sans`).
    - `StaleWhileRevalidate` for `/data/catalogo.json` and `/data/gasolina/**/*.json` (allows instant offline viewing of previously consulted municipalities).

---

## 5. Phased Execution Roadmap

Every phase below corresponds to focused Pull Requests following our Git branching workflow.

### Phase 0 — Core Extraction & Decoupling (`transition-to-Sina`) ✅
- [x] Extract `cre_gasolina.py`, `paths.py`, `credentials.py`, and `timezone.py` into `src/gasolina/`, removing all FastAPI, SQLAlchemy, Gas LP, Supermarket, and LLM dependencies.
- [x] Extract `catalogo_municipios.json` and `ubicaciones_gasolineras.parquet` (11,023 stations) into `datos/seeds/`.
- [x] Implement `gasolina.pipeline.seeds` with PyArrow predicate filtering and static JSON export.
- [x] Extract modular `GasolinaPage` + Leaflet UI components into `app/` with a clean static JSON client.
- [x] Add baseline `pytest` suite (`tests/test_seeds.py`), `README.md`, and `SPEC.md`.

### Phase 1 — Static Batch Builder & Resilience (`feat/static-pipeline-cli`)
- [ ] Build CLI entry point (`python -m gasolina.pipeline.build`) supporting `--estado`, `--municipio`, and `--all` (national build) with bounded concurrency (`ThreadPoolExecutor` / `asyncio` + polite rate limiting).
- [ ] Add exponential backoff, HTTP timeout handling, and fallback preservation of prior JSON files when CNE endpoints hiccup.
- [ ] Generate `/data/meta.json` indexing only municipalities with active station prices so the frontend hides empty municipalities automatically.
- [ ] Add unit tests with mocked CNE responses covering empty municipalities, malformed prices, and stale-data preservation.

### Phase 2 — Preact Migration & Bundle Slimming (`feat/preact-migration`)
- [ ] Replace `react` / `react-dom` with `preact` and `@preact/preset-vite` in `app/package.json` and `app/vite.config.ts`.
- [ ] Replace `react-router-dom` with lightweight URL `history.replaceState` + `URLSearchParams` hook (single-page app needs no multi-route router).
- [ ] Audit Leaflet integration under Preact (either `preact/compat` with `react-leaflet` or a thin 80-line direct `L.map` component to eliminate wrapper overhead).
- [ ] Configure `base` path in `vite.config.ts` for GitHub Pages (`/gasolina/` or custom domain).

### Phase 3 — PWA Manifest, Offline Mode & Geolocation UX (`feat/pwa-offline`)
- [ ] Configure `vite-plugin-pwa` with `manifest.webmanifest`, maskable icons, and iOS install hints ("Share -> Add to Home Screen").
- [ ] Configure Workbox runtime caching for `/data/*.json` and offline banner detection (`navigator.onLine`).
- [ ] Add optional national bounding-box / geohash index (`/data/municipios_bbox.json`) so clicking "Use my location" on initial load auto-selects the user's municipality without typing.

### Phase 4 — CI/CD & Scheduled GitHub Pages Deployment (`ci/github-actions-pages`)
- [ ] Create `.github/workflows/ci.yml`: runs `ruff`, `pytest`, and `npm --prefix app run build` on every Pull Request.
- [ ] Create `.github/workflows/daily-prices.yml`: runs daily at `12:00 UTC` (06:00 Mexico City) + `workflow_dispatch`, executes the static pipeline, builds `app/dist` with `/data`, and deploys atomically to GitHub Pages (`actions/deploy-pages`).
- [ ] Create `.github/workflows/refresh-coordinates.yml`: manual/monthly workflow to detect unmapped CRE permits and open a PR updating `ubicaciones_gasolineras.parquet`.

---

## 6. Definition of Done (v1.0 Release)

**Gasolina v1.0** is ready for public announcement under **Sina-OS** when:
1. Publicly live on GitHub Pages over HTTPS with zero server/database dependencies.
2. Daily GitHub Actions cron completes reliably and updates static JSON prices across Mexico.
3. Lighthouse PWA, Performance, Accessibility, and Best Practices scores are **>= 95** on mobile.
4. Installable as a standalone app on both **iOS (Safari)** and **Android (Chrome)**, rendering the last consulted municipality even when offline.
5. CI test suite (`pytest` + TypeScript/Vite build) is 100% green and enforced on `main`.
