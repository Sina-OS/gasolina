# SPEC.md — Gasolina (Sina-OS)

## Serverless Mexican Fuel Price Tracker & Progressive Web App

---

## 1\. Vision, Purpose & Scope

**Gasolina** is a free, open-source civic tool under the **Sina-OS** ecosystem designed to help everyday drivers and households in Mexico find the most affordable **Magna (Regular)**, **Premium**, and **Diesel** stations near them.

### 1.1 Why a Dedicated Repository?

In the original `sina` monolith, fuel tracking shared a FastAPI server, PostgreSQL database, APScheduler worker, Google OAuth layer, supermarket scrapers, and local LLM containers. That coupling meant a simple public map required running and paying for persistent server infrastructure.

By splitting **Gasolina** into its own repository, we enforce a **100% serverless, zero-runtime-cost architecture**:

- Fuel prices change at most once per day.  
- Station coordinates are sourced directly from official government regulatory declarations (**14,963** verified permits in compressed Parquet \+ daily live XML sync under CRE/CNE `Acuerdo A/041/2018`).  
- Pre-computing static `.json` files via **GitHub Actions** and serving them with an installable **Preact \+ Vite PWA** on **GitHub Pages** (`https://sina-os.github.io/gasolina/`) eliminates backend servers, databases, cold starts, and hosting bills permanently.

### 1.2 Explicit Non-Goals (Separation of Concerns)

To keep this repository clean, maintainable, and resilient:

- **No active backend server** (no FastAPI, Flask, Express, or runtime containers).  
- **No operational database** (no PostgreSQL, SQLite, or MongoDB in production).  
- **No AI / LLM / Vision dependencies** (those belong exclusively to [`Sina-OS/agent-widget`](https://github.com/Sina-OS/agent-widget)).  
- **No user accounts, cookies, or tracking** — 100% public, privacy-preserving, client-side geolocation only.

---

## 2\. Architecture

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

## 3\. Data Pipeline & Contracts

### 3.1 Foundational Seed Layer (`datos/seeds/`)

| File | Records | Purpose |
| :---- | :---: | :---- |
| `catalogo_municipios.json` | 32 states, 2,476 municipalities | Maps normalized Mexican state and municipality names to official CNE `entidadId` and `municipioId` codes. |
| `ubicaciones_gasolineras.parquet` | 14,963 stations | Authoritative CRE & `CNE/PL/...` permit coordinates (`Acuerdo A/041/2018` official registry, `zstd` compressed, verified within Mexico bounds `14.0°..33.5° N`, `-118.5°..-86.0° W` and scrubbed of cross-municipality spatial outliers). |

### 3.2 Partitioned Static JSON Layout

All static endpoints use deterministic ASCII kebab-case slugs (`slugify("Baja California Sur")` \-\> `baja-california-sur`) so URLs never suffer double-encoding issues across CDNs and Service Worker caches:

1. **`/data/meta.json`** — Build timestamp, total active stations, unmapped permit count, and `{ "activos": { "<estado>": ["<municipio>", ...] } }` used by the UI to dynamically hide municipalities with zero CNE stations.  
2. **`/data/catalogo.json`** — Full `{ "estados": { "<estado>": ["<municipio>", ...] } }` fallback directory.  
3. **`/data/municipios_bbox.json`** — Compact `[estado, municipio, minLat, minLng, maxLat, maxLng, centerLat, centerLng]` tuples (\~42 KB) powering instant offline GPS-to-municipality resolution.  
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
9. **Autocomplete Case, Accent & Blur Glitches:** Added accent-insensitive search (`"mexico"` \-\> `"México"`), Spanish preposition-aware title casing (`"Coahuila de Zaragoza"`), blur restoration, and one-tap `×` clear buttons.  
10. **Blocking `window.alert()` Calls & Tooltip HTML Injection:** Replaced `alert()` modals with non-blocking auto-dismissing status notices and HTML-escaped Leaflet tooltip strings.  
11. **Missing 3,941 Official Permits (incl. `CNE/PL/.../2025–2026`) & 224 Cross-State Mislabeled Coordinates:** Integrated automated daily ingestion of the official government XML registry (`publicaciones/places`, Acuerdo A/041/2018), expanding coverage from 11,022 to **14,963** permits and adding a `120 km` intra-municipality Haversine median guard (`filtrar_puntos_coherentes_municipio`) so rogue cross-state pins are suppressed on the map without dropping station prices.  
12. **Scheduled GitHub Pages Artifact Indexing Race (`No artifacts named "github-pages" were found`) & Retired Municipality Ghosts:** Splitting `daily-prices.yml` into two sequential jobs (`build` \-\> `deploy` with `needs: build`), upgrading to `upload-pages-artifact@v4` \+ `deploy-pages@v5`, verifying REST artifact indexing prior to deployment with automatic retry, and moving crons off `:00`/`:30` peak minutes (`42 0,6,12,18 * * *`) eliminated Twirp `ArtifactService/ListArtifacts` eventual-consistency races while ensuring `actions/cache` always persists extracted CNE JSONs. Also added automatic cleanup when a municipality's last station closes permanently (`Value: []`) vs. preserving `cache_vencido` on `Success: false` or HTTP errors.

### 3.4 Frontend UX & Interaction Specification (v1.2–v1.4 Ergonomics Contract)

To guarantee a zero-friction, clutter-free experience across narrow mobile screens (iPhone/Android) and desktop browsers, all UI modifications MUST adhere to the following interaction contracts:

#### A. Header & Map Control Consolidation (Zero Horizontal Scroll & Touch-Clean Canvas)

- **Eliminate horizontally scrolling map toolbars:** Primary actions must never hide off-screen inside an `overflow-x-auto` carousel.  
- **Breathing Top Control Bar (above the map — strictly 2 controls so long city names never cramp on `375px` phones):** Includes a subtle, zero-emoji language toggle (**`ES | EN`**) positioned discreetly so foreign visitors can switch the UI to English without cluttering the 2-item map control bar.  
  1. **Municipality Selector (`📍 Municipio, Estado ▾`, `flex-1 min-w-0`):** Generous horizontal room to read the full municipality name; opens `LocationPickerModal` (`/` or `⌘K` on desktop).  
  2. **Compact Fuel Dropdown (`Magna ▾`):** Slim trigger pill (\~85px wide) whose dropdown popover lists `Magna`, `Premium`, and `Diésel` alongside each fuel's live lowest price (`$22.89`).  
- **Minimal On-Map Floating Controls:**  
  1. **Top-Left Cluster:** Always-visible **`★ Más barata`** quick-focus pill \+ (on Mobile `< lg`) **`Tanque 40 L · $915`** live tank pill showing real-time total tank cost at a glance and toggling the `FuelCalculator` bottom sheet on tap.  
  2. **Corner Action Cluster (FABs) & Proportional Radius Framing:** Compact corner controls for **Location (`Ubicación`)**, **Radius Toggle (`2 km` / `5 km`)**, and **1-tap Reference Pin placement** (complementing the directly draggable user reference pin). Configure Leaflet with fractional zoom (`zoomSnap: 0.25, zoomDelta: 0.5`) and compute `fitBounds` tightly over the active radius circle (subtracting only top bar height plus \~16–24 px uniform padding) so 5 km occupies the same viewport proportion (\~80–85% of the minor map axis) as 2 km without excessive zoom-out.  
  3. **Touch-Clean Zoom Controls & Fuel-Switch Viewport Lock:** Hide Leaflet's `+ / -` zoom buttons on coarse-pointer / mobile screens (`< sm`, where two-finger pinch-to-zoom is native) while keeping them on desktop (`>= sm`). Switching between `Magna`, `Premium`, and `Diésel` inside the same municipality must **never** re-run `fitBounds` or zoom out — preserving the user's exact pan position, zoom level, and active reference point (`municipioKey` guard).

#### B. Stacking Context & Z-Index Hierarchy

- **Root Cause Prevention:** Leaflet map panes (`z-index: 200–700`) and floating map controls (`z-index: 400–430`) must never bleed through top-level modals.  
- **Strict Z-Index Contract:**  
  - Map \+ floating overlays wrapper: `relative isolate z-10` (traps all internal Leaflet and overlay z-indices inside a `z-10` stacking context).  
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
- **Minimize Beneath Card (Never Close & Lose Context) \+ Full-Row Click Area:**  
  - Every station card inside `ComparisonPanel` (Mobile and Web) uses the **entire card surface** as its click/tap target to focus that station on the map (with `stopPropagation` isolated strictly to the `×` remove button).  
  - **Single Comparison Trigger Rule (v1.4 — Zero Redundant Buttons):** When all sheets/panels are closed while a comparison is active, display strictly ONE persistent docked trigger labeled **`Lista comparativa (N)`** (EN: **Compare list (N)**), removing the duplicate secondary `"Comparativa (N)"` button. Tapping a station inside `ComparisonPanel` to view it on the map minimizes `ComparisonPanel` into that single compact docked bar (**`Lista comparativa (N) ▲`**) directly beneath `StationDetail`. Remove the redundant in-card **`Ver comparativa (N)`** button from `StationDetail.tsx` since the minimized `Lista comparativa (N)` bar remains visible directly beneath the card; `StationDetail.tsx` retains only membership actions (**`Comparar`** / **`+ A comparativa`** / **`Quitar`**).

#### D. Price-Ranked Numbering (`#1`–`#4`), All-Ages Copy & Unavailable-Fuel Honesty

- **Price-Based Ranking:** Compared stations with an active price for the chosen fuel are always sorted and numbered **`#1` (cheapest) through `#4` (most expensive)** by price per liter (tie-breaking by shorter distance), both inside `ComparisonPanel` and on `#1`–`#4` map pin badges — never by click order.  
- **Direct, All-Ages Copy (No `"Opción"` or Dot Clutter):**  
  - `#1`: Clean `#1` chip + spaced label **`La más barata`** (`Cheapest` in EN) with total tank cost and price/L — zero `"OPCIÓN"` prefix and zero `·` dot separator.  
  - `#2`, `#3`, `#4`: State clearly how much *more* expensive each option is relative to `#1`: **`Es $X.XX más cara que la #1 (+$Y.YY/L)`** (or `Rinde X.X L menos que la #1 (+$Y.YY/L)` in peso mode).  
- **Unavailable-Fuel Honesty on Fuel Switch:** When the user switches the fuel dropdown (e.g. `Magna` → `Premium` or `Diésel`), stations already in `comparadas` that do not sell that fuel **must NOT silently vanish**; render them muted at the bottom of `ComparisonPanel` (unnumbered) labeled **`No vende Premium`** / **`No vende Diésel`**.

#### E. Bi-Directional Non-Destructive Focus in `FuelCalculator`, Input Ergonomics & `PriceSpectrum` Sync

- **Single-Card vs. Dual-Card Comparison (`FuelCalculator.tsx`):**  
  - When the active station IS the cheapest benchmark (`focoNumero === barataNumero`), render strictly **one card** titled **`Es la más barata a menos de {radio} km`** (or **`Es la más barata del municipio`** when no radius is active) with zero duplicate bottom card and zero `"Estás viendo la opción más económica"` banner.  
  - When a different station is selected, place the comparative difference badge **inside the top `Estación seleccionada` card, right beneath the main result**, calculated directly from the screen-rounded totals (integer cents / hundredths of a liter):  
    - **By liters:** `Pagas $X.XX menos` (green) / `Pagas $X.XX más` (red) / `Pagas lo mismo` (neutral).  
    - **By pesos:** `Te dan X.XX L más` (green) / `Te dan X.XX L menos` (red) / `Te dan lo mismo` (neutral).  
  - Display the selected station's distance inside its card (highlighting **`Fuera del radio de {radio} km`** when outside the active radius). The bottom card shows only **`La más barata a menos de {radio} km`** (or municipality fallback), station name, price/L, and total — no difference text — and tapping either card pans/focuses the map and `PriceSpectrum` indicator without overwriting selection.  
- **Gray Default Placeholder & Hard Input Cap (`useGasolinaState.ts`, `FuelCalculator.tsx`):** Default fill-up (`40` L / `$500` MXN) renders as a muted gray placeholder (`monto: 0`) so users can type a custom value immediately without backspacing first, while enforcing a hard input & state lock (`MAX_CALC_LITROS = 1000` L, `MAX_CALC_PESOS = 25000` MXN, blocking `-`, `+`, `e`/`E`) so unrealistic values cannot be typed.  
- **`PriceSpectrum` & `ComparisonPanel` Declutter:** Keep strictly `Mínimo`, `Promedio`, `Máximo` (omitting redundant station count, `·` dots, and `"Brecha en tu municipio"`), showing the live selection row only when an active station is focused. Separate all metadata items in `ComparisonPanel` with clean spacing instead of `·` dots.

#### F. Visual Identity, Inverted Active-Pin Focus & Colorblindness (CVD) Accessibility

- **Colorblind-Safe Desert Palette (Machado 2009 CVD Calibrated \+ WCAG 2.1 AA):**  
  - Preserves the warm *Calypte costae* desert aesthetic while pairing muted hummingbird sage (`Barato`: `#3b6b5b` light pin / `#366b5a` dark pin; text `#366857` / `#6bb39b`) with warm high-luminance golden ochre (`Promedio`: `#a16f17` pin & `#9c6b16` text light / `#b07c1e` pin & `#dfa645` text dark) and deep brick-terracotta (`Caro`: `#9e3322` light / `#b54230` dark) — preserving strong perceptual $\Delta E$ separation under **Protanopia**, **Deuteranopia**, and **Tritanopia**.  
- **Distinct Natural Botanical Green `#1` Cheapest Token (`--color-price-best`, Star-Free):**  
  - Unselected `#1` cheapest station (outside active comparison) stays inside our natural green family with roughly 2× higher saturation/chroma than `Barato` — **Vivid Botanical Green (`#1e7a4d` light / `#1f8253` dark, text `#1b7347` / `#3cc985`)** with a warm cream border and zero star glyph (`★` removed across pins, buttons, cards, and calculator) — so users immediately distinguish `#1` from regular cheap stations while keeping `>= 4.5:1` WCAG 2.1 AA contrast and strong CVD separation.  
- **Warm Beige Surface Inversion & Semantic Separation (v1.4 — Purple Reserved for Comparisons):**  
  - Replace cold pure white (`#ffffff`) on all inverted active/focused map capsules with the page's warm desert beige surface token (preserving dark-mode surface harmony) so selected markers feel warm and cohesive with the *Calypte costae* palette.  
  - **Purple Strictly for Compared Stations (\#1–\#4):** Unfocused compared stations render in Brand Purple fill (`#7a2492`) with warm-beige text. When a compared station is actively focused/selected, its capsule inverts to **Warm Beige fill \+ Brand Purple text & 2px border (`#7a2492`)** \+ elevated scale (`1.15x`).  
  - **Semantic Color Inversion for Non-Compared Selected Stations (including initial load):** When selecting or previewing any station NOT in the active comparison list, invert its own semantic price category onto the Warm Beige surface with a 2px border and elevated scale (1.15x), maintaining WCAG 2.1 AA contrast (\>= 4.5:1) on beige: **Cheapest \#1** (Warm Beige fill \+ Botanical Green `#186840` text/border), **Barato (Low)** (Warm Beige fill \+ Sage `#2d594a` text/border), **Promedio (Mid)** (Warm Beige fill \+ darkened Golden Ochre `#85580e` text/border), and **Caro (High)** (Warm Beige fill \+ Brick-Terracotta `#9e3322` text/border).
- **Clean Dot-Free Controls & Leaflet 1.9.4 Hygiene:** Avoid generic decorative indicator dots alongside text labels in header dropdowns (`FuelDropdown.tsx`) and floating location notices. Override Leaflet 1.9.4's `mix-blend-mode: plus-lighter` (`normal` + `256.5px` micro-bleed + `--color-sand-100` container background) to eliminate fractional-zoom white grid lines, and route keyboard `:focus-visible` strictly onto `.gas-pin-capsule` rather than Leaflet's `0×0` marker wrappers or SVG `<path>` elements.

#### G. Human-Readable Station Names (Corporate Suffix Cleanup)

- **Non-Destructive Display Formatter (`formatearNombreEstacion` in `app/src/lib/format.ts`):**  
  - Raw CNE station names arrive in ALL-CAPS fiscal registry format (`"OPERADORA RIO COLORADO, S. DE R.L. DE C.V."`, `"SERVICIO KINO S.A. DE C.V."`), wasting narrow mobile card space and fatiguing readability.  
  - At the UI presentation layer (preserving raw permit/name strings untouched in static JSONs), strip trailing corporate suffixes (`S.A. DE C.V.`, `SA DE CV`, `S. DE R.L. DE C.V.`, `S.A.P.I. DE C.V.`, `S.C.`) and apply Spanish preposition-aware title-casing while keeping recognized short acronyms/brands uppercase (`PEMEX`, `BP`, `OXXO`, `SHELL`, `MOBIL`, `ARCO`, `G500`, `Z3`, `GP`, `CF`) \-\> **`Operadora Río Colorado`**, **`Servicio Kino`**.

#### H. Official Currency Note & Search Engine Discoverability (SEO / GSC)

- **CNE Currency Scope (`MXN/L` Only):** Both `api-reportediario.cne.gob.mx/api/EstacionServicio/Petroliferos` and the CRE/CNE XML feeds (`Acuerdo A/041/2018`) report `PrecioVigente` strictly in **Mexican Pesos per liter (`MXN/L`)**; no per-station USD/MXN exchange rate is transmitted by CNE. Any future USD conversion feature should source a single daily national reference rate (e.g., Banxico FIX) at the pipeline metadata level (`meta.json`).  
- **Google Search Console & Static SEO:** `app/index.html` includes permanent `<meta name="google-site-verification" ... />` ownership metadata, canonical URL (`https://sina-os.github.io/gasolina/`), Open Graph tags, and Schema.org `WebApplication` JSON-LD, paired with `app/public/googlee4baf5ea99d06a6e.html`, `robots.txt`, and `sitemap.xml` (all bypassed via `navigateFallbackDenylist` in Workbox so crawlers and browsers receive raw files directly).  
- **Search Engine Brand Identity & Temporary Purple-Drop Favicon (v1.4):** Reuse the existing PWA purple-drop icon (`app/public/pwa-192x192.png`) and generate a derived square `app/public/favicon-48x48.png` (meeting Google Search's 48px multiple rule), declaring explicit `<link rel="icon" type="image/png" sizes="48x48">`, `<link rel="icon" type="image/png" sizes="192x192">`, and `<link rel="shortcut icon">` tags in `app/index.html` so search results replace the generic gray globe icon until the final brand logo is ready. Reinforce Site Name signals to counter "GitHub Documentation" attribution in Google Search: brand-first `<title>` ("Sina Gasolina — Precios de gasolina hoy en México"), `<meta property="og:site_name" content="Sina Gasolina" />`, `<meta name="application-name" content="Sina Gasolina" />`, canonical URL, and a Schema.org WebSite JSON-LD block ("name": "Sina Gasolina", "alternateName": \["Gasolina — Sina-OS", "Sina-OS Gasolina"\], "url": "https\://sina-os.github.io/gasolina/"), followed by manual "Request Indexing" in Google Search Console post-deploy.

#### I. Overlapping & Nearby Station Collision Handling (Zoom-Only AABB Pill Clustering)

- **Zero-Dependency Rectangular AABB Collision (`StationMap.tsx`):** Below zoom `16`, match actual price-pill screen dimensions (`62×25 px` via `map.latLngToLayerPoint()`) instead of circular point distance so side-by-side overlapping pills group consistently while keeping actively selected and compared pins individually visible on top.  
- **Clean Aggregate Cluster Pill (Occluded Children Hidden):** While collapsed (`zoom < 16`), hide occluded child capsules completely and render strictly one clean aggregate pill at the group's centroid showing the lowest price + `+N` counter chip with layered card elevation.  
- **Always-Smooth GPU Zoom (No Spiderfy Lines, Never Millimetric Zoom):** Tapping any collapsed `+N` cluster pill closes open tooltips and animates a hardware-accelerated CSS3 `setView` (`zoomAnimationThreshold: 8`, incremental marker reuse via `markersByNumRef` eliminating DOM teardown hitches) to the exact zoom needed for comfortable visual clearance (`1.85×` pill box), bounded by viewport fit and hard-capped at `zoom 16.25` (street/block context, never millimetric building zoom). At `zoom >= 16`, `+N` clustering dissolves completely and any opposite-corner co-located capsules receive a subtle lineless micro-nudge (`despejarSolapeCapsulas`) so every price stays legible without connector lines; selecting a station never zooms back out.

#### J. Zero-Friction 1-Tap GPS Municipality & State Auto-Inference

- **Traveler & Highway Driver Ergonomics (geoMunicipio.ts, useUbicacion.ts, GasolinaPage.tsx):** Tapping **Ubicación** must automatically infer and switch to the user's `{ estado, municipio }` from offline `municipios_bbox.json` without requiring manual selection or prior knowledge of local place names (designed for foreign visitors and highway/freight drivers).  
- **Deterministic Offline Resolution Rules:**  
  - Match all municipalities whose bounding box contains (lat, lng); if adjacent bounding boxes overlap, tie-break by shortest Haversine distance to the municipality centroid.  
  - If GPS coordinates fall outside all municipal bounding boxes (e.g., open highway stretches), fall back to the nearest Mexican municipality centroid within a 50 km radius.  
  - If the user is outside Mexico (\> 50 km from the nearest municipality), keep the current municipality loaded and display a clear non-blocking status notice.  
- **Seamless Feedback:** Automatically load the inferred municipality's station data, frame the map around the user's GPS position using the proportional radius rule, and show a subtle, dot-free translucent frosted-glass micro-pill (`.glass-subtle`, `2.6s` fade-away, zero layout shift) confirming the detected municipality and state (e.g., `"En Hermosillo, Sonora"`).

#### K. Subtle Bilingual Support (Spanish / English)

- **Lightweight Zero-Dependency i18n (app/src/lib/i18n.ts):** Implement a typed static ES/EN string dictionary (\< 1.5 KB gzipped, zero external i18n libraries) toggled via a discreet **`ES | EN`** switch (no flags or emojis).  
- **Deterministic Default & Persistence:** Default to Spanish ("es") on first visit, persist user selection in `localStorage` (wrapped in `try/catch` for Safari Private Mode safety), and synchronize `document.documentElement.lang` ("es" \| "en").  
- **Translation Scope:** Translate all UI controls, buttons, comparison messages, tank calculator labels, empty/offline states, and location notices immediately without reloading or losing map/comparison state. Keep official Mexican station names, addresses, and state/municipality names untouched, clarify fuel names in English ("Magna (Regular)", "Premium", "Diesel"), and retain explicit MXN/L units.

---

## 4\. Phased Execution Roadmap

### Phase 0 — Core Extraction & Decoupling (`transition-to-Sina`) ✅

- [x] Extract `cre_gasolina.py`, `paths.py`, `credentials.py`, and `timezone.py` into `src/gasolina/`, removing all FastAPI, SQLAlchemy, Gas LP, Supermarket, and LLM dependencies.  
- [x] Extract `catalogo_municipios.json` and `ubicaciones_gasolineras.parquet` into `datos/seeds/`.  
- [x] Implement `gasolina.pipeline.seeds` with PyArrow predicate filtering and static JSON export.  
- [x] Extract modular `GasolinaPage` \+ Leaflet UI components into `app/`.  
- [x] Add baseline `pytest` suite, `README.md`, and `SPEC.md`.

### Phase 1 — Static Batch Builder & Resilience (`feat/serverless-pwa`) ✅

- [x] Build CLI entry point (`python -m gasolina.pipeline.build`) supporting `--estado`, `--municipio`, `--all`, and `--full-catalog` with bounded `ThreadPoolExecutor` concurrency.  
- [x] Add thread-local `requests.Session` with `urllib3` exponential backoff, price outlier guards, Mexico coordinate bounds validation, and stale JSON preservation (`fuente: "cache_vencido"`).  
- [x] Generate `/data/meta.json` indexing active municipalities so the frontend hides empty municipalities automatically, plus `gasolina.pipeline.refresh_coords` with Nominatim fallback.  
- [x] Add unit tests (`test_seeds.py`, `test_scraping.py`, `test_build_cli.py`) covering mocked CNE responses, empty payloads, corrupted coordinates, price outliers, and stale preservation.

### Phase 2 — Pure Preact Migration & Bundle Slimming (`feat/serverless-pwa`) ✅

- [x] Replace `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, and `react-leaflet` with pure **Preact** (`~19 KB gzipped` main bundle — less than 1/3 of the 60 KB budget).  
- [x] Implement lightweight `useUrlParams` and `useJsonQuery` hooks \+ native \~180-line `L.map` `StationMap.tsx` lazy chunk.  
- [x] Configure `base` path in `vite.config.ts` auto-switching between `/gasolina/` (`GITHUB_PAGES=true`) and `/` (local dev).

### Phase 3 — PWA Manifest, Offline Mode & Geolocation UX (`feat/serverless-pwa`) ✅

- [x] Configure `vite-plugin-pwa` with `manifest.webmanifest`, `192x192` / `512x512` / maskable / Apple touch PNG icons, and Android \+ iOS Safari install prompt (`InstallPromptButton.tsx`).  
- [x] Configure Workbox `NetworkFirst` (`networkTimeoutSeconds: 3`) runtime caching for `/data/**/*.json`, `CacheFirst` for viewed OSM tiles, and `OfflineBanner.tsx`.  
- [x] Generate `/data/municipios_bbox.json` and implement client-side `resolverMunicipioPorGps()` for 1-tap GPS municipality detection right from the welcome screen and header.

### Phase 4 — CI/CD & Scheduled GitHub Pages Deployment (`feat/serverless-pwa`) ✅

- [x] Create `.github/workflows/ci.yml`: runs `ruff`, `pytest`, TypeScript check, Vite PWA build, and enforces the `< 60 KB` gzipped bundle budget on every PR.  
- [x] Create `.github/workflows/daily-prices.yml`: runs every 6 hours (`00:42`, `06:42`, `12:42`, `18:42` CST) \+ `push` \+ `workflow_dispatch`, decouples `build` (CNE extraction \+ `actions/cache` \+ `upload-pages-artifact@v4`) from `deploy` (`needs: build` \+ artifact indexing verification \+ `deploy-pages@v5` with retry).  
- [x] Create `.github/workflows/refresh-coordinates.yml`: weekly Sunday (`14:23 UTC`) workflow to sync official XML permits, geocode unmapped CNE stations with 120 km spatial guards, verify `pytest`, and auto-commit `ubicaciones_gasolineras.parquet` to `main`.

### Phase 5 — Mobile & Web UI/UX Elevation (`feat/ui-ux-elevation`) ✅

- [x] Eliminate iOS Safari forced viewport auto-zoom (`16px` mobile inputs, `inputMode="decimal"`, `touch-action: manipulation`, `overflow-x: clip`, dynamic `theme-color`, and `safe-area-inset-bottom`).  
- [x] Implement `LocationPickerModal.tsx` (unified nationwide municipality/state search, `/` & `⌘K` shortcuts, recent locations, and 1-tap GPS).  
- [x] Upgrade `StationMap.tsx` with zoom-adaptive cartographic price capsules (`$22.89 ★`), desktop hover synchronization, and mobile bottom-sheet centering offset.  
- [x] Build dual responsive architecture: Desktop Split Command-Center \+ Mobile `Mapa | Ranking | Ahorro` workspace with swipeable `MobileStationSheet.tsx`, `PriceSpectrum.tsx` gauge, detour-aware sorting, monthly savings projection, and 1-tap **Google Maps / Waze / Apple Maps** routing (`RouteLinks.tsx`).

### Phase 6 — Radical Map-First Simplification (`refactor/radical-ui-simplification`) ✅

- [x] Remove `StationListPanel.tsx`, `MobileStationSheet.tsx`, `SavingsBadge.tsx`, and `CategoryBadge.tsx` (\~920 net lines removed, main bundle slimmed to **23.5 KB gzipped**).  
- [x] Replace fixed GPS zoom-16 with balanced `fitBounds` around the active `2 km` / `5 km` search perimeter, add draggable reference pin, and implement empty-map click visual soft reset (`EMPTY_MAP_CLICK`) preserving `comparadas`.  
- [x] Invert `FuelCalculator.tsx` hierarchy (protagonist selected station on top, cheapest reference below) and unify station inspection into a single minimalist floating `StationDetail.tsx` card.

### Phase 7 — Mobile & Web Ergonomics, Chained Comparison & Visual Hierarchy (`refactor/radical-ui-simplification`) ✅

- [x] **Step 7.1 — Stacking Context, Breathing Header & Touch-Clean Map Controls (`GasolinaPage.tsx`, `MapToolbar.tsx`, `StationMap.tsx`, `LocationPickerModal.tsx`):**  
  - Wrap the map \+ floating overlays container in `relative isolate z-10` and elevate `LocationPickerModal.tsx` to `z-[1000]` so map controls never overlap state/municipality selection on Mobile or Web.  
  - Keep strictly **2 controls** in the top bar above the map: wide Municipality selector (`flex-1 min-w-0`) \+ compact **Fuel Dropdown (`Magna ▾`, showing lowest prices inside its menu)** so narrow `375px` phones never truncate city names.  
  - Slim `MapToolbar.tsx` into zero-scroll map overlays: top-left **`★ Más barata`** \+ (on Mobile `< lg`) **`Tanque 40 L · $915`** live tank pill, paired with a compact corner FAB cluster for **GPS**, **Radius (`2/5 km`)**, and **Reference Pin**.  
  - Hide Leaflet's `+ / -` zoom buttons on mobile/touch viewports (`< sm`), preserving them on desktop (`>= sm`).  
- [x] **Step 7.2 — Signature Emerald \+ Gold `★` Identity (`index.css`, `StationMap.tsx`, `MapToolbar.tsx`):**  
  - Add `--color-price-best` (`#0f8a5f` light / `#10b981` dark) \+ Gold `★` (`#fbbf24`) styling for the `#1` cheapest station capsule and quick-focus button.  
  - Preserve the Emerald \+ Gold `★` body when selected by adding an outer Violet brand focus halo \+ `1.14x` scale elevation instead of overwriting the capsule fill with purple.  
- [x] **Step 7.3 — Chained 1–4 Comparison State Machine with Smart `2/4` Disarm (`useGasolinaState.ts`, `StationDetail.tsx`):**  
  - Cap `comparadas` at **4 stations**; pressing `Comparar` on station `1/4` arms chained mode for the next pin tap (`2/4`), **auto-opens `ComparisonPanel`**, and **automatically disarms** chained mode so 2-station comparisons finish cleanly without accidental additions.  
  - Pressing **`+ Agregar otra`** inside `ComparisonPanel` (while `< 4`) minimizes the mobile sheet and re-arms chained mode for 1 additional pick (`3/4` or `4/4`, auto-disarming after each pick).  
  - Add an in-card **`Ver comparativa (N)`** button inside `StationDetail.tsx` and render a **minimized docked comparison bar directly beneath `StationDetail`** on mobile whenever a user focuses a station from the comparison list.  
- [x] **Step 7.4 — Price-Ranked `#1`–`#4` Comparison, All-Ages Copy, Unavailable-Fuel State & Clean Names (`ComparisonPanel.tsx`, `StationMap.tsx`, `format.ts`):**  
  - Implement `formatearNombreEstacion()` in `format.ts` (stripping `S.A. DE C.V.` / `S. DE R.L. DE C.V.` and applying acronym-safe title casing) across `StationDetail`, `ComparisonPanel`, `FuelCalculator`, and map tooltips.  
  - Sort and number active compared stations strictly by price (`#1` cheapest → `#4` priciest) across both `ComparisonPanel.tsx` and `#1`–`#4` map badges, rendering any compared station that does not sell the switched fuel muted at the bottom as **`No vende [Combustible]`**.  
  - Expand click hit-area to the **entire station row card** in `ComparisonPanel.tsx` and update `#2`–`#4` copy to **`Es $X.XX más cara que la #1`**.  
- [x] **Step 7.5 — Bi-Directional Non-Destructive Calculator Navigation & Spectrum Cleanup (`FuelCalculator.tsx`, `PriceSpectrum.tsx`):**  
  - Make the top **`Estación seleccionada`** card in `FuelCalculator.tsx` clickable to pan/focus the map onto the selected station.  
  - Update the bottom **`★ La más barata`** click handler to preview/pan the map to the cheapest station **without overwriting** `Estación seleccionada`, enabling seamless back-and-forth toggling between both stations.  
  - Remove the `"Hasta $X vs. máx. (40 L)"` label from `PriceSpectrum.tsx`.  
- [x] **Step 7.6 — Verification & Production Rollout:**  
  - Verify `npm --prefix app run lint` (`tsc -b --noEmit`), `npm --prefix app run build` (\< 60 KB gzipped bundle budget), `uv run ruff check`, and `uv run pytest` pass with zero errors or warnings before merging `refactor/radical-ui-simplification` into `main`.

### Phase 8 — CVD Colorblind Accessibility, Viewport Continuity & Search Console SEO (`feat/ux-a11y-seo`) ✅

- [x] Lock Leaflet viewport (`center`, `zoom`, and user reference point) across `Magna` / `Premium` / `Diésel` fuel switches via `municipioKey` guard in `StationMap.tsx`.  
- [x] Invert actively focused/selected station pin to **White fill (`#ffffff`) \+ Brand Purple text & border (`#7a2492`)** across map clicks, `ComparisonPanel` selection, and `FuelCalculator` focus while keeping non-focused compared options Purple-with-White.  
- [x] Update contextual comparison button copy in `StationDetail.tsx` (`+ A comparativa` when adding to an active list) and standardize location labels from `"Mi GPS"` to `"Ubicación"`.  
- [x] Calibrate desert price palette (`index.css`, `StationMap.tsx`) for **Protanopia, Deuteranopia, and Tritanopia** (`Machado 2009` CVD simulation \+ WCAG 2.1 AA contrast), tripling red-green CVD $\Delta E$ separation without losing the warm *Calypte costae* identity.  
- [x] Configure Google Search Console verification (`<meta name="google-site-verification" ...>` \+ `app/public/googlee4baf5ea99d06a6e.html` with Workbox `navigateFallbackDenylist`), canonical metadata, Schema.org `WebApplication` JSON-LD, `robots.txt`, and `sitemap.xml`.

### Phase 9 — V1 Final Polish: Comparison Declutter, Cartographic Precision, Warm Semantic Pins, Bilingual Support & Search Identity (`feat/v1-final-polish`) ✅

- [x] **Step 9.1 — Comparison Controls Deduplication (`GasolinaPage.tsx`, `ComparisonPanel.tsx`, `StationDetail.tsx`):** Consolidate closed-panel active-comparison triggers into a single persistent **`Lista comparativa (N)`** / **Compare list (N)** button, eliminating the duplicate "Comparativa (N)" button. Remove the redundant **Ver comparativa** button from inside `StationDetail.tsx` while keeping the minimized **`Lista comparativa (N)`** bar docked directly beneath the card.  
- [x] **Step 9.2 — Overlapping Station Spiderfy (`StationMap.tsx`):** Implement lightweight pixel-space collision detection (\< 32 px via `map.latLngToLayerPoint`) with temporary radial spiderfy (\~28–36 px) and 1px connector lines on tap, auto-collapsing on empty-map click or zoom-out, plus a subtle stack cue (+N or double-edge) on unexpanded overlapping clusters.  
- [x] **Step 9.3 — Proportional Radius Zoom Framing (`StationMap.tsx`):** Enable fractional zoom (`zoomSnap: 0.25, zoomDelta: 0.5`) and adjust `fitBounds` padding on radius toggles (2 km \<-\> 5 km) so both radii fill \~80–85% of the minor map axis proportionally without excessive zoom-out at 5 km.  
- [x] **Step 9.4 — Warm Beige Inversion & Semantic Active Pins (`index.css`, `StationMap.tsx`):** Replace cold white (`#ffffff`) on inverted active pins with the warm desert beige page surface token. Restrict purple inversion (Warm Beige \+ Brand Purple) exclusively to stations in the active comparison list; invert non-compared selected stations (including initial selection) into Warm Beige \+ their own semantic price color (Emerald-Jade \#1, Sage-Spruce Low, darkened Golden Ochre Mid, Brick-Terracotta High) verified at \>= 4.5:1 WCAG AA contrast.  
- [x] **Step 9.5 — Hardened 1-Tap GPS Municipality/State Auto-Inference (`geoMunicipio.ts`, `useUbicacion.ts`, `GasolinaPage.tsx`):** Audit and harden `resolverMunicipioPorGps()` with overlapping-bbox centroid tie-breaking, 50 km highway nearest-municipality fallback, out-of-Mexico guard, automatic municipality switching without opening `LocationPickerModal`, and a brief detected-location confirmation notice.  
- [x] **Step 9.6 — Subtle Bilingual ES \| EN Support (`app/src/lib/i18n.tsx`, `MapToolbar.tsx`, UI components):** Add a zero-dependency typed ES/EN dictionary (\< 1.5 KB gzipped) with a discreet **`ES | EN`** toggle, `localStorage` persistence, `document.lang` sync, and instant UI translation while preserving official station/place names and MXN/L units.  
- [x] **Step 9.7 — Search Identity & Temporary Purple-Drop Favicon (`app/index.html`, `app/public/`):** Generate `app/public/favicon-48x48.png` from the existing purple-drop PWA icon, declare explicit 48x48 and 192x192 `<link rel="icon">` tags, add brand-first `<title>`, `og:site_name`, `application-name`, and Schema.org WebSite JSON-LD ("Sina Gasolina"), and run Request Indexing in Google Search Console post-deploy.  
- [x] **Step 9.8 — Verification & V1 Freeze:** Verify `npm --prefix app run lint`, `npm --prefix app run build` (strictly \< 60 KB gzipped main bundle), `uv run ruff check`, `uv run pytest`, and WCAG AA contrast on all Warm Beige \+ semantic pin pairs; merge `feat/v1-final-polish` into `main` to close V1 prior to opening `feat/v2-community`.

---

## 5\. Production Readiness Checklist

### v1.0 Foundation (Live on `main`)

- [x] Zero server/database runtime dependencies (100% static \+ GitHub Pages ready).  
- [x] Automated 6-hourly GitHub Actions CNE sync \+ weekly coordinate seed auto-sync workflow.  
- [x] Main Preact PWA bundle **\< 27 KB gzipped** (\< 60 KB budget) with lazy-loaded Leaflet chunk.  
- [x] Standalone installable PWA on iOS (Safari) and Android (Chrome) with offline JSON & app-shell caching.  
- [x] Automated `ruff` \+ `pytest` \+ TypeScript \+ Vite build suite 100% green.  
- [x] Merged into `main` and deployed live at **`https://sina-os.github.io/gasolina/`**.

### v1.2 UX & Ergonomics Gate (Target for `refactor/radical-ui-simplification` Merge)

- [x] Zero horizontal-scroll map toolbars on mobile (2-item top bar `[Municipio ▾] + [Magna ▾]`, on-map `[★ Más barata] + [Tanque 40 L · $X]` pills, corner FABs, and hidden `+ / -` zoom buttons on touch viewports).  
- [x] `LocationPickerModal` (`z-[1000]`) cleanly overlays isolated map controls (`isolate z-10`) on Mobile and Web.  
- [x] Chained 1–4 comparison auto-arms on `1/4`, auto-opens and disarms at `2/4` (with `+ Agregar otra` for `3/4` & `4/4`), minimizes beneath `StationDetail` on mobile pin focus, ranks `#1`–`#4` by price, shows **`No vende [Combustible]`** instead of dropping stations on fuel switch, and uses plain `"Es $X más cara que la #1"` copy with full-card click targets.  
- [x] Clean human-readable station display names (`formatearNombreEstacion` stripping `S.A. DE C.V.` / `S. DE R.L. DE C.V.` legalese).  
- [x] Bi-directional non-destructive map focus between `Estación seleccionada` and `★ La más barata` in `FuelCalculator`, plus decluttered `PriceSpectrum`.  
- [x] Distinct Emerald-Jade \+ Gold `★` unselected `#1` identity, inverted White-with-Purple active pin focus, CVD-calibrated daltonismo-safe desert palette, preserved zoom on fuel switch, and Google Search Console verification \+ `sitemap.xml` / `robots.txt`.

### v1.4 Final V1 Closure Gate (Target for `feat/v1-final-polish` Merge & V1 Freeze)

- [x] Zero redundant comparison buttons: only a single **`Lista comparativa (N)`** trigger appears when panels are closed with an active comparison, and **Ver comparativa** is removed from inside `StationDetail.tsx`.  
- [x] Overlapping/adjacent stations (\< 32 px) cleanly fan out via lightweight pixel-space spiderfy on tap without obscuring nearby cheaper stations, using zero external clustering dependencies.  
- [x] Toggling between 2 km and 5 km frames the active search circle proportionally via fractional Leaflet zoom (`zoomSnap: 0.25`) with no excessive zoom-out at 5 km.  
- [x] Inverted active pins use the warm desert beige surface token (no cold white); purple is reserved strictly for compared stations, while non-compared selected pins invert into Warm Beige \+ their own semantic price color at \>= 4.5:1 WCAG AA contrast.  
- [x] Tapping **Ubicación** seamlessly infers and switches to the user's `{ estado, municipio }` offline (including overlapping borders and highway stretches within 50 km) with clear confirmation and out-of-Mexico handling.  
- [x] Subtle **`ES | EN`** switcher translates the full UI instantaneously without page reload or state loss, keeping main Preact bundle strictly \< 60 KB gzipped.  
- [x] Temporary purple-drop favicon (48x48 \+ 192x192) and Schema.org WebSite / `og:site_name` metadata are live at 200 OK and submitted for re-indexing in Google Search Console.