# SPEC.md — Gasolina (Sina-OS)

## Serverless Mexican Fuel Price Tracker & Progressive Web App

---

## 1. Vision, Purpose & Scope

**Gasolina** is a free, open-source civic tool under the **Sina-OS** ecosystem designed to help everyday drivers and households in Mexico find the most affordable **Magna (Regular)**, **Premium**, and **Diesel** stations near them.

### 1.1 Why a Dedicated Repository?

In the original `sina` monolith, fuel tracking shared a FastAPI server, PostgreSQL database, APScheduler worker, Google OAuth layer, supermarket scrapers, and local LLM containers. That coupling meant a simple public map required running and paying for persistent server infrastructure.

By splitting **Gasolina** into its own repository, we enforce a **100% serverless, zero-runtime-cost architecture**:
- Fuel prices change at most once per day.
- Station coordinates are sourced directly from official government regulatory declarations (**14,963** verified permits in compressed Parquet + daily live XML sync under CRE/CNE `Acuerdo A/041/2018`).
- Pre-computing static `.json` files via **GitHub Actions** and serving them with an installable **Preact + Vite PWA** on **GitHub Pages** (`https://sina-os.github.io/gasolina/`) eliminates backend servers, databases, cold starts, and hosting bills permanently.

### 1.2 Explicit Non-Goals (Separation of Concerns)

To keep this repository clean, maintainable, and resilient:
- **No active backend server** (no FastAPI, Flask, Express, or runtime containers).
- **No operational database** (no PostgreSQL, SQLite, or MongoDB in production).
- **No AI / LLM / Vision dependencies** (those belong exclusively to [`Sina-OS/agent-widget`](https://github.com/Sina-OS/agent-widget)).
- **No user accounts, cookies, or tracking** — 100% public, privacy-preserving, client-side geolocation only.

---

## 2. Architecture

```
┌──────────────────────────────────────────────────────────────────────────┐
│                     GITHUB ACTIONS (Scheduled Cron)                      │
│       4 Daily Cuts: 00:42, 06:42, 12:42, 18:42 America/Mexico_City       │
│                                                                          │
│  [Job 1: `build`]                                                        │
│  1. Restore prior static JSON cache (`actions/cache` for stale fallback) │
│  2. Sync live Official CRE/CNE `places` XML + `ubicaciones_gasolineras`  │
│  3. Fetch CNE/CRE prices (`gasolina.pipeline.build`) across 2,476 muns   │
│  4. Apply 5-layer ETL + spatial outlier guard (<=120 km municipal median)│
│  5. Purge retired 0-station municipalities; preserve stale on CNE errors │
│  6. Build PWA + upload `github-pages` artifact + commit `actions/cache`  │
│                                                                          │
│  [Job 2: `deploy` (`needs: build`)]                                      │
│  7. Verify artifact indexing + atomic `deploy-pages@v5` with retry       │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │ Atomic GitHub Pages deploy
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│              GITHUB PAGES (`https://sina-os.github.io/gasolina/`)        │
│                                                                          │
│  /index.html · /manifest.webmanifest · /sw.js · /assets/*.js             │
│  /data/meta.json · /data/catalogo.json · /data/municipios_bbox.json      │
│  /data/gasolina/<slug_estado>/<slug_municipio>.json (~5–45 KB gzipped)   │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │ HTTPS (Workbox NetworkFirst + 3s offline fallback)
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                  USER DEVICE (iOS / Android / Desktop)                   │
│       Pure Preact (~24 KB gzip) · Vite PWA · Tailwind v4 · Leaflet.js    │
│                                                                          │
│  • Dual Ergonomics: Split Command-Center (Web) + Map/Sheet Carousel (iOS)│
│  • Unified 32-state municipality search (`/` or `⌘K`) + 1-tap GPS        │
│  • Live Map Price Capsules (`$22.89 ★`) + Municipal Price Spectrum Gauge │
│  • Detour-aware sort + Tank/Monthly savings + Google / Waze / Apple Maps │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Data Pipeline & Contracts

### 3.1 Foundational Seed Layer (`datos/seeds/`)

| File | Records | Purpose |
| :--- | :---: | :--- |
| `catalogo_municipios.json` | 32 states, 2,476 municipalities | Maps normalized Mexican state and municipality names to official CNE `entidadId` and `municipioId` codes. |
| `ubicaciones_gasolineras.parquet` | 14,963 stations | Authoritative CRE & `CNE/PL/...` permit coordinates (`Acuerdo A/041/2018` official registry, `zstd` compressed, verified within Mexico bounds `14.0°..33.5° N`, `-118.5°..-86.0° W` and scrubbed of cross-municipality spatial outliers). |

### 3.2 Partitioned Static JSON Layout

All static endpoints use deterministic ASCII kebab-case slugs (`slugify("Baja California Sur")` -> `baja-california-sur`) so URLs never suffer double-encoding issues across CDNs and Service Worker caches:

1. **`/data/meta.json`** — Build timestamp, total active stations, unmapped permit count, and `{ "activos": { "<estado>": ["<municipio>", ...] } }` used by the UI to dynamically hide municipalities with zero CNE stations.
2. **`/data/catalogo.json`** — Full `{ "estados": { "<estado>": ["<municipio>", ...] } }` fallback directory.
3. **`/data/municipios_bbox.json`** — Compact `[estado, municipio, minLat, minLng, maxLat, maxLng, centerLat, centerLng]` tuples (~42 KB) powering instant offline GPS-to-municipality resolution.
4. **`/data/gasolina/<slug_estado>/<slug_municipio>.json`** — Municipality payload adhering to `GasolinaResponse`:

```json
{
  "status": "ok",
  "fuente": "static",
  "fecha_datos": "2026-12-05T06:05:12-06:00",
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
      "fecha_extraccion": "2026-12-05T06:05:12-06:00"
    }
  ]
}
```

### 3.3 Legacy Bugs Identified & Resolved During Migration

During our audit of the legacy `sina` codebase, seeds, and production rollout, 12 defects were identified and permanently fixed:
1. **Corrupted Seed Coordinate (`PL/20670/EXP/ES/2017` in Delicias, Chihuahua had `lat: 2272.49, lng: -355773.1`):** Cleaned from `ubicaciones_gasolineras.parquet` and guarded with `es_coordenada_valida_mx()` across both seed readers and scrapers so invalid coordinates can never break Leaflet `fitBounds`.
2. **Broken Selected Marker Halo CSS (`var(--color-price-low)35`):** Replaced invalid hex-alpha concatenation onto CSS custom properties in `StationMap.tsx` with theme-resolved hex palettes so selected markers render crisp glow rings.
3. **Unmapped Stations Dropped from KPIs, Ranking & Calculator:** Decoupled `todasEstaciones` (price analytics) from `marcadores` (map pins) in `GasolinaPage.tsx` so stations awaiting geocoding still appear in KPIs, Top-10 cheapest rankings, and savings calculations.
4. **Accent-Sensitive `"Diésel"` Matching:** Replaced case/accent-fragile substring checks in `cre_gasolina.py` with Unicode NFD normalization so `"Diesel"`, `"Diésel"`, and `"DIÉSEL"` all map reliably.
5. **Duplicate Station Rows in `pivot_table`:** Grouped station metadata strictly by normalized `Numero` permit before pivoting fuel columns so minor CNE string variations never duplicate stations.
6. **Unfiltered CNE Price Typos (`$0` / `$2,399/L`):** Added `limpiar_precio_mxn()` (`10.0 <= price <= 50.0` MXN/L) and ghost-station filtering.
7. **Safari Lockdown / Private Mode Crash:** Wrapped all `localStorage` and `matchMedia` calls in `theme.ts` inside `try/catch` blocks to prevent `SecurityError` crashes prior to app mount.
8. **State Reset Wiping User Preferences & Stuck Fuel Pill:** Replaced full `RESET` on municipality change with `CHANGE_MUNICIPIO` (preserving chosen fuel, calculator input, and active GPS pin) plus auto-fallback when a municipality does not sell `magna`.
9. **Autocomplete Case, Accent & Blur Glitches:** Added accent-insensitive search (`"mexico"` -> `"México"`), Spanish preposition-aware title casing (`"Coahuila de Zaragoza"`), blur restoration, and one-tap `×` clear buttons.
10. **Blocking `window.alert()` Calls & Tooltip HTML Injection:** Replaced `alert()` modals with non-blocking auto-dismissing status notices and HTML-escaped Leaflet tooltip strings.
11. **Missing 3,941 Official Permits (incl. `CNE/PL/.../2025–2026`) & 224 Cross-State Mislabeled Coordinates:** Integrated automated daily ingestion of the official government XML registry (`publicaciones/places`, Acuerdo A/041/2018), expanding coverage from 11,022 to **14,963** permits and adding a `120 km` intra-municipality Haversine median guard (`filtrar_puntos_coherentes_municipio`) so rogue cross-state pins are suppressed on the map without dropping station prices.
12. **Scheduled GitHub Pages Artifact Indexing Race (`No artifacts named "github-pages" were found`) & Retired Municipality Ghosts:** Splitting `daily-prices.yml` into two sequential jobs (`build` -> `deploy` with `needs: build`), upgrading to `upload-pages-artifact@v4` + `deploy-pages@v5`, verifying REST artifact indexing prior to deployment with automatic retry, and moving crons off `:00`/`:30` peak minutes (`42 0,6,12,18 * * *`) eliminated Twirp `ArtifactService/ListArtifacts` eventual-consistency races while ensuring `actions/cache` always persists extracted CNE JSONs. Also added automatic cleanup when a municipality's last station closes permanently (`Value: []`) vs. preserving `cache_vencido` on `Success: false` or HTTP errors.

---

## 4. Phased Execution Roadmap

### Phase 0 — Core Extraction & Decoupling (`transition-to-Sina`) ✅
- [x] Extract `cre_gasolina.py`, `paths.py`, `credentials.py`, and `timezone.py` into `src/gasolina/`, removing all FastAPI, SQLAlchemy, Gas LP, Supermarket, and LLM dependencies.
- [x] Extract `catalogo_municipios.json` and `ubicaciones_gasolineras.parquet` into `datos/seeds/`.
- [x] Implement `gasolina.pipeline.seeds` with PyArrow predicate filtering and static JSON export.
- [x] Extract modular `GasolinaPage` + Leaflet UI components into `app/`.
- [x] Add baseline `pytest` suite, `README.md`, and `SPEC.md`.

### Phase 1 — Static Batch Builder & Resilience (`feat/serverless-pwa`) ✅
- [x] Build CLI entry point (`python -m gasolina.pipeline.build`) supporting `--estado`, `--municipio`, `--all`, and `--full-catalog` with bounded `ThreadPoolExecutor` concurrency.
- [x] Add thread-local `requests.Session` with `urllib3` exponential backoff, price outlier guards, Mexico coordinate bounds validation, and stale JSON preservation (`fuente: "cache_vencido"`).
- [x] Generate `/data/meta.json` indexing active municipalities so the frontend hides empty municipalities automatically, plus `gasolina.pipeline.refresh_coords` with Nominatim fallback.
- [x] Add unit tests (`test_seeds.py`, `test_scraping.py`, `test_build_cli.py`) covering mocked CNE responses, empty payloads, corrupted coordinates, price outliers, and stale preservation.

### Phase 2 — Pure Preact Migration & Bundle Slimming (`feat/serverless-pwa`) ✅
- [x] Replace `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, and `react-leaflet` with pure **Preact** (`~19 KB gzipped` main bundle — less than 1/3 of the 60 KB budget).
- [x] Implement lightweight `useUrlParams` and `useJsonQuery` hooks + native ~180-line `L.map` `StationMap.tsx` lazy chunk.
- [x] Configure `base` path in `vite.config.ts` auto-switching between `/gasolina/` (`GITHUB_PAGES=true`) and `/` (local dev).

### Phase 3 — PWA Manifest, Offline Mode & Geolocation UX (`feat/serverless-pwa`) ✅
- [x] Configure `vite-plugin-pwa` with `manifest.webmanifest`, `192x192` / `512x512` / maskable / Apple touch PNG icons, and Android + iOS Safari install prompt (`InstallPromptButton.tsx`).
- [x] Configure Workbox `NetworkFirst` (`networkTimeoutSeconds: 3`) runtime caching for `/data/**/*.json`, `CacheFirst` for viewed OSM tiles, and `OfflineBanner.tsx`.
- [x] Generate `/data/municipios_bbox.json` and implement client-side `resolverMunicipioPorGps()` for 1-tap GPS municipality detection right from the welcome screen and header.

### Phase 4 — CI/CD & Scheduled GitHub Pages Deployment (`feat/serverless-pwa`) ✅
- [x] Create `.github/workflows/ci.yml`: runs `ruff`, `pytest`, TypeScript check, Vite PWA build, and enforces the `< 60 KB` gzipped bundle budget on every PR.
- [x] Create `.github/workflows/daily-prices.yml`: runs every 6 hours (`00:42`, `06:42`, `12:42`, `18:42` CST) + `push` + `workflow_dispatch`, decouples `build` (CNE extraction + `actions/cache` + `upload-pages-artifact@v4`) from `deploy` (`needs: build` + artifact indexing verification + `deploy-pages@v5` with retry).
- [x] Create `.github/workflows/refresh-coordinates.yml`: weekly Sunday (`14:23 UTC`) workflow to sync official XML permits, geocode unmapped CNE stations with 120 km spatial guards, verify `pytest`, and auto-commit `ubicaciones_gasolineras.parquet` to `main`.

### Phase 5 — Mobile & Web UI/UX Elevation (`feat/ui-ux-elevation`) ✅
- [x] Eliminate iOS Safari forced viewport auto-zoom (`16px` mobile inputs, `inputMode="decimal"`, `touch-action: manipulation`, `overflow-x: clip`, dynamic `theme-color`, and `safe-area-inset-bottom`).
- [x] Implement `LocationPickerModal.tsx` (unified nationwide municipality/state search, `/` & `⌘K` shortcuts, recent locations, and 1-tap GPS).
- [x] Upgrade `StationMap.tsx` with zoom-adaptive cartographic price capsules (`$22.89 ★`), desktop hover synchronization, and mobile bottom-sheet centering offset.
- [x] Build dual responsive architecture: Desktop Split Command-Center + Mobile `Mapa | Ranking | Ahorro` workspace with swipeable `MobileStationSheet.tsx`, `PriceSpectrum.tsx` gauge, detour-aware sorting, monthly savings projection, and 1-tap **Google Maps / Waze / Apple Maps** routing (`RouteLinks.tsx`).

---

## 5. Production Readiness Checklist (v1.0)

- [x] Zero server/database runtime dependencies (100% static + GitHub Pages ready).
- [x] Automated 6-hourly GitHub Actions CNE sync + weekly coordinate seed auto-sync workflow.
- [x] Main Preact PWA bundle **24.3 KB gzipped** (< 60 KB budget) with lazy-loaded Leaflet chunk.
- [x] Standalone installable PWA on iOS (Safari) and Android (Chrome) with offline JSON & app-shell caching.
- [x] Automated `ruff` + `pytest` + TypeScript + Vite build suite 100% green.
- [x] Merged into `main` and deployed live at **`https://sina-os.github.io/gasolina/`**.
