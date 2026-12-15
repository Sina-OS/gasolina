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
│       Pure Preact (~23.5 KB gzip) · Vite PWA · Tailwind v4 · Leaflet.js  │
│                                                                          │
│  • Map-First Canvas: Top Municipality + Fuel Dropdown + Corner Map FABs  │
│  • Signature Emerald + Gold `★` Cheapest Pin & Quick-Focus Pill          │
│  • Chained 1–4 Station Comparison (`#1`–`#4` by price, docked minimize)  │
│  • Inverted Bi-Directional Tank Calculator + Google / Waze / Apple Maps  │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Data Pipeline & Contracts

### 3.1 Foundational Seed Layer (`datos/seeds/`)

| File                                |             Records             | Purpose                                                                                                                                                                                                                                                 |
| :---------------------------------- | :-----------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `catalogo_municipios.json`        | 32 states, 2,476 municipalities | Maps normalized Mexican state and municipality names to official CNE `entidadId` and `municipioId` codes.                                                                                                                                           |
| `ubicaciones_gasolineras.parquet` |         14,963 stations         | Authoritative CRE & `CNE/PL/...` permit coordinates (`Acuerdo A/041/2018` official registry, `zstd` compressed, verified within Mexico bounds `14.0°..33.5° N`, `-118.5°..-86.0° W` and scrubbed of cross-municipality spatial outliers). |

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

### 3.4 Frontend UX & Interaction Specification (v1.2 Ergonomics Contract)

To guarantee a zero-friction, clutter-free experience across narrow mobile screens (iPhone/Android) and desktop browsers, all UI modifications MUST adhere to the following interaction contracts:

#### A. Header & Map Control Consolidation (Zero Horizontal Scroll & Touch-Clean Canvas)

- **Eliminate horizontally scrolling map toolbars:** Primary actions must never hide off-screen inside an `overflow-x-auto` carousel.
- **Breathing Top Control Bar (above the map — strictly 2 controls so long city names never cramp on `375px` phones):**
  1. **Municipality Selector (`📍 Municipio, Estado ▾`, `flex-1 min-w-0`):** Generous horizontal room to read the full municipality name; opens `LocationPickerModal` (`/` or `⌘K` on desktop).
  2. **Compact Fuel Dropdown (`Magna ▾`):** Slim trigger pill (~85px wide) whose dropdown popover lists `Magna`, `Premium`, and `Diésel` alongside each fuel's live lowest price (`$22.89`).
- **Minimal On-Map Floating Controls:**
  1. **Top-Left Cluster:** Always-visible **`★ Más barata`** quick-focus pill + (on Mobile `< lg`) **`Tanque 40 L · $915`** live tank pill showing real-time total tank cost at a glance and toggling the `FuelCalculator` bottom sheet on tap.
  2. **Corner Action Cluster (FABs):** Compact corner controls for **Location (`Ubicación`)**, **Radius Toggle (`2 km` / `5 km`)**, and **1-tap Reference Pin placement** (complementing the directly draggable user reference pin).
  3. **Touch-Clean Zoom Controls & Fuel-Switch Viewport Lock:** Hide Leaflet's `+ / -` zoom buttons on coarse-pointer / mobile screens (`< sm`, where two-finger pinch-to-zoom is native) while keeping them on desktop (`>= sm`). Switching between `Magna`, `Premium`, and `Diésel` inside the same municipality must **never** re-run `fitBounds` or zoom out — preserving the user's exact pan position, zoom level, and active reference point (`municipioKey` guard).

#### B. Stacking Context & Z-Index Hierarchy

- **Root Cause Prevention:** Leaflet map panes (`z-index: 200–700`) and floating map controls (`z-index: 400–430`) must never bleed through top-level modals.
- **Strict Z-Index Contract:**
  - Map + floating overlays wrapper: `relative isolate z-10` (traps all internal Leaflet and overlay z-indices inside a `z-10` stacking context).
  - Sticky application header: `z-30`.
  - Global modals (`LocationPickerModal`, dialogs): **`z-[1000]`** rendered above the isolated map workspace on both Mobile and Web.

#### C. Chained 1-to-4 Station Comparison Flow, Smart `2/4` Disarm & Persistent Docked Minimize

- **Chained Selection with Smart Auto-Disarm at `2/4` (`1/4` → `2/4`, then on-demand `3/4` & `4/4`):**
  1. Tapping a station opens the single floating `StationDetail` card. Pressing **`Comparar`** adds it as station `1/4` and **arms chained comparison mode** (displaying a concise bottom prompt: *"1/4 · Toca otra estación en el mapa para comparar"*).
  2. Tapping a 2nd pin on the map **directly adds station `2/4`**, **auto-opens `ComparisonPanel`**, and **automatically disarms chained mode** — ensuring the 80% case (comparing 2 stations) finishes cleanly so subsequent map exploration never accidentally pollutes the comparison list.
  3. To add a **3rd or 4th station (`3/4`, `4/4`)**, tapping **`+ Agregar otra`** inside `ComparisonPanel` minimizes the mobile sheet and **re-arms chained mode for 1 additional pin tap** (auto-disarming after each pick and hard-capping at `4/4`; users may also tap **`+ A comparativa`** / **`Quitar`** inside any station's `StationDetail` card, which dynamically switches from `Comparar` at `0` queued stations to `+ A comparativa` once `>= 1` station is queued).
- **Auto-Open & "+ Agregar otra" Ergonomics:**
  - **Desktop (`>= lg`):** `ComparisonPanel` opens **automatically** in the right sidebar as soon as `>= 2` stations are selected and remains visible alongside the map.
  - **Mobile (`< lg`):** Opens automatically as a bottom sheet upon adding station `2/4` (and upon completing `3/4` or `4/4`), exposing **`+ Agregar otra`** while `< 4` stations are selected.
- **Minimize Beneath Card (Never Close & Lose Context) + Full-Row Click Area:**
  - Every station card inside `ComparisonPanel` (Mobile and Web) uses the **entire card surface** as its click/tap target to focus that station on the map (with `stopPropagation` isolated strictly to the `×` remove button).
  - **Mobile Persistence:** Tapping a station inside `ComparisonPanel` to view it on the map **minimizes** `ComparisonPanel` into a **compact docked bar directly beneath `StationDetail`** (`Ver comparativa (N) ▲`) rather than closing it, **and** `StationDetail` also exposes an in-card **`Ver comparativa (N)`** button whenever `N >= 2` stations are queued.

#### D. Price-Ranked Numbering (`#1`–`#4`), All-Ages Copy & Unavailable-Fuel Honesty

- **Price-Based Ranking:** Compared stations with an active price for the chosen fuel are always sorted and numbered **`#1` (cheapest) through `#4` (most expensive)** by price per liter (tie-breaking by shorter distance), both inside `ComparisonPanel` and on `#1`–`#4` map pin badges — never by click order.
- **Direct, All-Ages Copy:**
  - `#1`: Labeled **`★ Opción #1 · La más barata`** with total tank cost and price/L.
  - `#2`, `#3`, `#4`: State clearly how much *more* expensive each option is relative to `#1`: **`Es $X.XX más cara que la #1`** (for the active tank size, paired with `+$Y.YY/L`, or `Rinde X.X L menos que la #1` in peso mode).
- **Unavailable-Fuel Honesty on Fuel Switch:** When the user switches the fuel dropdown (e.g. `Magna` → `Premium` or `Diésel`), stations already in `comparadas` that do not sell that fuel **must NOT silently vanish**; render them muted at the bottom of `ComparisonPanel` (unnumbered) labeled **`No vende Premium`** / **`No vende Diésel`**.

#### E. Bi-Directional Non-Destructive Focus in `FuelCalculator` & `PriceSpectrum` Cleanup

- **Bi-Directional Map Jump Without Losing Selection:**
  - Both the top **`Estación seleccionada`** box and the bottom **`★ La más barata`** box in `FuelCalculator.tsx` are clickable controls that pan/focus the map onto their respective station.
  - Tapping **`★ La más barata`** inside the calculator pans/focuses the map to preview the cheapest station **without overwriting** the user's `Estación seleccionada` in the top box, allowing effortless back-and-forth map comparison by tapping either box.
- **`PriceSpectrum` Declutter:** Remove the `"Hasta $X vs. máx. (40 L)"` text completely from `PriceSpectrum.tsx`, keeping only Mínimo, Promedio, Máximo, station count, and the clean visual bar inside the collapsible summary.

#### F. Visual Identity, Inverted Active-Pin Focus & Colorblindness (CVD) Accessibility

- **Colorblind-Safe Desert Palette (Machado 2009 CVD Calibrated + WCAG 2.1 AA):**
  - Preserves the warm *Calypte costae* desert aesthetic while separating `Barato` onto the cool sage-spruce axis (`-b*`: `#2b6a58` light / `#3a7d69` dark), `Promedio` onto warm high-luminance golden ochre (`+b*`: `#a16f17` pin & `#9c6b16` text light / `#b07c1e` pin & `#dfa645` text dark), and `Caro` onto deep brick-terracotta (`#9e3322` light / `#b54230` dark) — tripling perceptual $\Delta E$ separation under **Protanopia** and **Deuteranopia** (`Barato vs Caro` lifted from `8.4–11.7` to `21.8–37.4`).
- **Distinct Unselected `#1` Cheapest Token (`--color-price-best`):**
  - Unselected `#1` cheapest station (outside active comparison) renders in **Emerald-Jade (`#0b8066` light / `#0d9476` dark)** with a **Gold star (`#fbbf24`)**.
- **Inverted Active / Focused Station Capsule (White + Brand Purple):**
  - Non-focused compared stations (`#1`–`#4`) render in **Brand Purple fill (`#7a2492`) with White text (`#ffffff`)**.
  - Whenever **any** station is actively selected or previewed (tapping a pin on the map, clicking one of the 2–4 options in `ComparisonPanel`, clicking `★ Más barata`, or toggling `Estación seleccionada` / `★ La más barata` in `FuelCalculator`), its map pin **inverts to White fill (`#ffffff`) with Brand Purple text & `2px` border (`#7a2492`, `8.42:1` AAA contrast)** + elevated scale (`1.15x`) so the focused pin stands out immediately against every other compared or regular pin.

#### G. Human-Readable Station Names (Corporate Suffix Cleanup)

- **Non-Destructive Display Formatter (`formatearNombreEstacion` in `app/src/lib/format.ts`):**
  - Raw CNE station names arrive in ALL-CAPS fiscal registry format (`"OPERADORA RIO COLORADO, S. DE R.L. DE C.V."`, `"SERVICIO KINO S.A. DE C.V."`), wasting narrow mobile card space and fatiguing readability.
  - At the UI presentation layer (preserving raw permit/name strings untouched in static JSONs), strip trailing corporate suffixes (`S.A. DE C.V.`, `SA DE CV`, `S. DE R.L. DE C.V.`, `S.A.P.I. DE C.V.`, `S.C.`) and apply Spanish preposition-aware title-casing while keeping recognized short acronyms/brands uppercase (`PEMEX`, `BP`, `OXXO`, `SHELL`, `MOBIL`, `ARCO`, `G500`, `Z3`, `GP`, `CF`) -> **`Operadora Río Colorado`**, **`Servicio Kino`**.

#### H. Official Currency Note & Search Engine Discoverability (SEO / GSC)

- **CNE Currency Scope (`MXN/L` Only):** Both `api-reportediario.cne.gob.mx/api/EstacionServicio/Petroliferos` and the CRE/CNE XML feeds (`Acuerdo A/041/2018`) report `PrecioVigente` strictly in **Mexican Pesos per liter (`MXN/L`)**; no per-station USD/MXN exchange rate is transmitted by CNE. Any future USD conversion feature should source a single daily national reference rate (e.g., Banxico FIX) at the pipeline metadata level (`meta.json`).
- **Google Search Console & Static SEO:** `app/index.html` includes permanent `<meta name="google-site-verification" ... />` ownership metadata, canonical URL (`https://sina-os.github.io/gasolina/`), Open Graph tags, and Schema.org `WebApplication` JSON-LD, paired with `app/public/googlee4baf5ea99d06a6e.html`, `robots.txt`, and `sitemap.xml` (all bypassed via `navigateFallbackDenylist` in Workbox so crawlers and browsers receive raw files directly).

---

## 4. Phased Execution Roadmap

### Phase 0 — Core Extraction & Decoupling (`transition-to-Sina`) ✅

- [X] Extract `cre_gasolina.py`, `paths.py`, `credentials.py`, and `timezone.py` into `src/gasolina/`, removing all FastAPI, SQLAlchemy, Gas LP, Supermarket, and LLM dependencies.
- [X] Extract `catalogo_municipios.json` and `ubicaciones_gasolineras.parquet` into `datos/seeds/`.
- [X] Implement `gasolina.pipeline.seeds` with PyArrow predicate filtering and static JSON export.
- [X] Extract modular `GasolinaPage` + Leaflet UI components into `app/`.
- [X] Add baseline `pytest` suite, `README.md`, and `SPEC.md`.

### Phase 1 — Static Batch Builder & Resilience (`feat/serverless-pwa`) ✅

- [X] Build CLI entry point (`python -m gasolina.pipeline.build`) supporting `--estado`, `--municipio`, `--all`, and `--full-catalog` with bounded `ThreadPoolExecutor` concurrency.
- [X] Add thread-local `requests.Session` with `urllib3` exponential backoff, price outlier guards, Mexico coordinate bounds validation, and stale JSON preservation (`fuente: "cache_vencido"`).
- [X] Generate `/data/meta.json` indexing active municipalities so the frontend hides empty municipalities automatically, plus `gasolina.pipeline.refresh_coords` with Nominatim fallback.
- [X] Add unit tests (`test_seeds.py`, `test_scraping.py`, `test_build_cli.py`) covering mocked CNE responses, empty payloads, corrupted coordinates, price outliers, and stale preservation.

### Phase 2 — Pure Preact Migration & Bundle Slimming (`feat/serverless-pwa`) ✅

- [X] Replace `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, and `react-leaflet` with pure **Preact** (`~19 KB gzipped` main bundle — less than 1/3 of the 60 KB budget).
- [X] Implement lightweight `useUrlParams` and `useJsonQuery` hooks + native ~180-line `L.map` `StationMap.tsx` lazy chunk.
- [X] Configure `base` path in `vite.config.ts` auto-switching between `/gasolina/` (`GITHUB_PAGES=true`) and `/` (local dev).

### Phase 3 — PWA Manifest, Offline Mode & Geolocation UX (`feat/serverless-pwa`) ✅

- [X] Configure `vite-plugin-pwa` with `manifest.webmanifest`, `192x192` / `512x512` / maskable / Apple touch PNG icons, and Android + iOS Safari install prompt (`InstallPromptButton.tsx`).
- [X] Configure Workbox `NetworkFirst` (`networkTimeoutSeconds: 3`) runtime caching for `/data/**/*.json`, `CacheFirst` for viewed OSM tiles, and `OfflineBanner.tsx`.
- [X] Generate `/data/municipios_bbox.json` and implement client-side `resolverMunicipioPorGps()` for 1-tap GPS municipality detection right from the welcome screen and header.

### Phase 4 — CI/CD & Scheduled GitHub Pages Deployment (`feat/serverless-pwa`) ✅

- [X] Create `.github/workflows/ci.yml`: runs `ruff`, `pytest`, TypeScript check, Vite PWA build, and enforces the `< 60 KB` gzipped bundle budget on every PR.
- [X] Create `.github/workflows/daily-prices.yml`: runs every 6 hours (`00:42`, `06:42`, `12:42`, `18:42` CST) + `push` + `workflow_dispatch`, decouples `build` (CNE extraction + `actions/cache` + `upload-pages-artifact@v4`) from `deploy` (`needs: build` + artifact indexing verification + `deploy-pages@v5` with retry).
- [X] Create `.github/workflows/refresh-coordinates.yml`: weekly Sunday (`14:23 UTC`) workflow to sync official XML permits, geocode unmapped CNE stations with 120 km spatial guards, verify `pytest`, and auto-commit `ubicaciones_gasolineras.parquet` to `main`.

### Phase 5 — Mobile & Web UI/UX Elevation (`feat/ui-ux-elevation`) ✅

- [X] Eliminate iOS Safari forced viewport auto-zoom (`16px` mobile inputs, `inputMode="decimal"`, `touch-action: manipulation`, `overflow-x: clip`, dynamic `theme-color`, and `safe-area-inset-bottom`).
- [X] Implement `LocationPickerModal.tsx` (unified nationwide municipality/state search, `/` & `⌘K` shortcuts, recent locations, and 1-tap GPS).
- [X] Upgrade `StationMap.tsx` with zoom-adaptive cartographic price capsules (`$22.89 ★`), desktop hover synchronization, and mobile bottom-sheet centering offset.
- [X] Build dual responsive architecture: Desktop Split Command-Center + Mobile `Mapa | Ranking | Ahorro` workspace with swipeable `MobileStationSheet.tsx`, `PriceSpectrum.tsx` gauge, detour-aware sorting, monthly savings projection, and 1-tap **Google Maps / Waze / Apple Maps** routing (`RouteLinks.tsx`).

### Phase 6 — Radical Map-First Simplification (`refactor/radical-ui-simplification`) ✅

- [X] Remove `StationListPanel.tsx`, `MobileStationSheet.tsx`, `SavingsBadge.tsx`, and `CategoryBadge.tsx` (~920 net lines removed, main bundle slimmed to **23.5 KB gzipped**).
- [X] Replace fixed GPS zoom-16 with balanced `fitBounds` around the active `2 km` / `5 km` search perimeter, add draggable reference pin, and implement empty-map click visual soft reset (`EMPTY_MAP_CLICK`) preserving `comparadas`.
- [X] Invert `FuelCalculator.tsx` hierarchy (protagonist selected station on top, cheapest reference below) and unify station inspection into a single minimalist floating `StationDetail.tsx` card.

### Phase 7 — Mobile & Web Ergonomics, Chained Comparison & Visual Hierarchy (`refactor/radical-ui-simplification`) ✅

- [X] **Step 7.1 — Stacking Context, Breathing Header & Touch-Clean Map Controls (`GasolinaPage.tsx`, `MapToolbar.tsx`, `StationMap.tsx`, `LocationPickerModal.tsx`):**
  - Wrap the map + floating overlays container in `relative isolate z-10` and elevate `LocationPickerModal.tsx` to `z-[1000]` so map controls never overlap state/municipality selection on Mobile or Web.
  - Keep strictly **2 controls** in the top bar above the map: wide Municipality selector (`flex-1 min-w-0`) + compact **Fuel Dropdown (`Magna ▾`, showing lowest prices inside its menu)** so narrow `375px` phones never truncate city names.
  - Slim `MapToolbar.tsx` into zero-scroll map overlays: top-left **`★ Más barata`** + (on Mobile `< lg`) **`Tanque 40 L · $915`** live tank pill, paired with a compact corner FAB cluster for **GPS**, **Radius (`2/5 km`)**, and **Reference Pin**.
  - Hide Leaflet's `+ / -` zoom buttons on mobile/touch viewports (`< sm`), preserving them on desktop (`>= sm`).
- [X] **Step 7.2 — Signature Emerald + Gold `★` Identity (`index.css`, `StationMap.tsx`, `MapToolbar.tsx`):**
  - Add `--color-price-best` (`#0f8a5f` light / `#10b981` dark) + Gold `★` (`#fbbf24`) styling for the `#1` cheapest station capsule and quick-focus button.
  - Preserve the Emerald + Gold `★` body when selected by adding an outer Violet brand focus halo + `1.14x` scale elevation instead of overwriting the capsule fill with purple.
- [X] **Step 7.3 — Chained 1–4 Comparison State Machine with Smart `2/4` Disarm (`useGasolinaState.ts`, `StationDetail.tsx`):**
  - Cap `comparadas` at **4 stations**; pressing `Comparar` on station `1/4` arms chained mode for the next pin tap (`2/4`), **auto-opens `ComparisonPanel`**, and **automatically disarms** chained mode so 2-station comparisons finish cleanly without accidental additions.
  - Pressing **`+ Agregar otra`** inside `ComparisonPanel` (while `< 4`) minimizes the mobile sheet and re-arms chained mode for 1 additional pick (`3/4` or `4/4`, auto-disarming after each pick).
  - Add an in-card **`Ver comparativa (N)`** button inside `StationDetail.tsx` and render a **minimized docked comparison bar directly beneath `StationDetail`** on mobile whenever a user focuses a station from the comparison list.
- [X] **Step 7.4 — Price-Ranked `#1`–`#4` Comparison, All-Ages Copy, Unavailable-Fuel State & Clean Names (`ComparisonPanel.tsx`, `StationMap.tsx`, `format.ts`):**
  - Implement `formatearNombreEstacion()` in `format.ts` (stripping `S.A. DE C.V.` / `S. DE R.L. DE C.V.` and applying acronym-safe title casing) across `StationDetail`, `ComparisonPanel`, `FuelCalculator`, and map tooltips.
  - Sort and number active compared stations strictly by price (`#1` cheapest → `#4` priciest) across both `ComparisonPanel.tsx` and `#1`–`#4` map badges, rendering any compared station that does not sell the switched fuel muted at the bottom as **`No vende [Combustible]`**.
  - Expand click hit-area to the **entire station row card** in `ComparisonPanel.tsx` and update `#2`–`#4` copy to **`Es $X.XX más cara que la #1`**.
- [X] **Step 7.5 — Bi-Directional Non-Destructive Calculator Navigation & Spectrum Cleanup (`FuelCalculator.tsx`, `PriceSpectrum.tsx`):**
  - Make the top **`Estación seleccionada`** card in `FuelCalculator.tsx` clickable to pan/focus the map onto the selected station.
  - Update the bottom **`★ La más barata`** click handler to preview/pan the map to the cheapest station **without overwriting** `Estación seleccionada`, enabling seamless back-and-forth toggling between both stations.
  - Remove the `"Hasta $X vs. máx. (40 L)"` label from `PriceSpectrum.tsx`.
- [X] **Step 7.6 — Verification & Production Rollout:**
  - Verify `npm --prefix app run lint` (`tsc -b --noEmit`), `npm --prefix app run build` (< 60 KB gzipped bundle budget), `uv run ruff check`, and `uv run pytest` pass with zero errors or warnings before merging `refactor/radical-ui-simplification` into `main`.

### Phase 8 — CVD Colorblind Accessibility, Viewport Continuity & Search Console SEO (`feat/ux-a11y-seo`) ✅

- [X] Lock Leaflet viewport (`center`, `zoom`, and user reference point) across `Magna` / `Premium` / `Diésel` fuel switches via `municipioKey` guard in `StationMap.tsx`.
- [X] Invert actively focused/selected station pin to **White fill (`#ffffff`) + Brand Purple text & border (`#7a2492`)** across map clicks, `ComparisonPanel` selection, and `FuelCalculator` focus while keeping non-focused compared options Purple-with-White.
- [X] Update contextual comparison button copy in `StationDetail.tsx` (`+ A comparativa` when adding to an active list) and standardize location labels from `"Mi GPS"` to `"Ubicación"`.
- [X] Calibrate desert price palette (`index.css`, `StationMap.tsx`) for **Protanopia, Deuteranopia, and Tritanopia** (`Machado 2009` CVD simulation + WCAG 2.1 AA contrast), tripling red-green CVD $\Delta E$ separation without losing the warm *Calypte costae* identity.
- [X] Configure Google Search Console verification (`<meta name="google-site-verification" ...>` + `app/public/googlee4baf5ea99d06a6e.html` with Workbox `navigateFallbackDenylist`), canonical metadata, Schema.org `WebApplication` JSON-LD, `robots.txt`, and `sitemap.xml`.

---

## 5. Production Readiness Checklist

### v1.0 Foundation (Live on `main`)

- [X] Zero server/database runtime dependencies (100% static + GitHub Pages ready).
- [X] Automated 6-hourly GitHub Actions CNE sync + weekly coordinate seed auto-sync workflow.
- [X] Main Preact PWA bundle **< 27 KB gzipped** (< 60 KB budget) with lazy-loaded Leaflet chunk.
- [X] Standalone installable PWA on iOS (Safari) and Android (Chrome) with offline JSON & app-shell caching.
- [X] Automated `ruff` + `pytest` + TypeScript + Vite build suite 100% green.
- [X] Merged into `main` and deployed live at **`https://sina-os.github.io/gasolina/`**.

### v1.2 UX & Ergonomics Gate (Target for `refactor/radical-ui-simplification` Merge)

- [X] Zero horizontal-scroll map toolbars on mobile (2-item top bar `[Municipio ▾] + [Magna ▾]`, on-map `[★ Más barata] + [Tanque 40 L · $X]` pills, corner FABs, and hidden `+ / -` zoom buttons on touch viewports).
- [X] `LocationPickerModal` (`z-[1000]`) cleanly overlays isolated map controls (`isolate z-10`) on Mobile and Web.
- [X] Chained 1–4 comparison auto-arms on `1/4`, auto-opens and disarms at `2/4` (with `+ Agregar otra` for `3/4` & `4/4`), minimizes beneath `StationDetail` on mobile pin focus, ranks `#1`–`#4` by price, shows **`No vende [Combustible]`** instead of dropping stations on fuel switch, and uses plain `"Es $X más cara que la #1"` copy with full-card click targets.
- [X] Clean human-readable station display names (`formatearNombreEstacion` stripping `S.A. DE C.V.` / `S. DE R.L. DE C.V.` legalese).
- [X] Bi-directional non-destructive map focus between `Estación seleccionada` and `★ La más barata` in `FuelCalculator`, plus decluttered `PriceSpectrum`.
- [X] Distinct Emerald-Jade + Gold `★` unselected `#1` identity, inverted White-with-Purple active pin focus, CVD-calibrated daltonismo-safe desert palette, preserved zoom on fuel switch, and Google Search Console verification + `sitemap.xml` / `robots.txt`.
