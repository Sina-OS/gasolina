import { createContext, type ComponentChildren } from "preact";
import { useCallback, useContext, useEffect, useMemo, useState } from "preact/hooks";

import type { Categoria } from "@/lib/precios";
import type { TipoCombustible } from "@/lib/types";

export type Idioma = "es" | "en";

const KEY_LANG = "gasolina.lang";

export function idiomaInicial(): Idioma {
  try {
    const saved = localStorage.getItem(KEY_LANG);
    if (saved === "en" || saved === "es") return saved;
  } catch {
    /* storage unavailable */
  }
  return "es";
}

export function aplicarIdioma(lang: Idioma): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang === "en" ? "en" : "es-MX";
  }
}

function guardarIdioma(lang: Idioma): void {
  try {
    localStorage.setItem(KEY_LANG, lang);
  } catch {
    /* storage unavailable */
  }
}

export const STRINGS = {
  es: {
    skipToContent: "Saltar al contenido",
    offlineBanner:
      "Sin conexión a internet · Puedes seguir consultando los municipios guardados en tu dispositivo.",
    installApp: "Instalar app",
    iosInstallTitle: "Instalar en iPhone / iPad",
    iosInstallAria: "Cómo instalar en iPhone o iPad",
    iosInstallPrefix: "En Safari toca el botón",
    iosInstallShare: "Compartir",
    iosInstallMid: "y elige",
    iosInstallAdd: "«Agregar a pantalla de inicio»",
    gotIt: "Entendido",
    lightModeAria: "Activar modo claro",
    darkModeAria: "Activar modo oscuro",
    lightModeTitle: "Modo claro",
    darkModeTitle: "Modo oscuro",
    langGroupAria: "Cambiar idioma",
    footerPrefix: "Herramienta pública de código abierto por",
    footerSuffix: "Precios vigentes oficiales de CNE / CRE actualizados cada 6 horas.",
    freshStale: (fecha: string) =>
      `Datos con fecha ${fecha} (puede haber cambios recientes)`,
    freshLive: (fecha: string) => `Actualizado el ${fecha}`,
    routeLinksAria: "Abrir ruta en aplicación de mapas",

    // Welcome & error states
    heroBadge: "32 estados · Precios vigentes CNE",
    heroTitle: "Encuentra la gasolina más barata antes de cargar",
    heroBody:
      "Explora el mapa oficial de Magna, Premium y Diésel en México, compara estaciones con un toque y calcula el costo real de tu tanque.",
    useMyLocation: "Usar mi ubicación",
    detectingMunicipality: "Detectando tu municipio…",
    searchLocation: "Buscar municipio o estado",
    loadingCatalog: "Cargando catálogo…",
    recentLocations: "Tus ubicaciones recientes",
    noStationsTitle: "Sin estaciones activas reportadas hoy",
    noStationsDetail: (mun: string, est: string) =>
      `La CNE no registra estaciones con precios vigentes en ${mun}, ${est}.`,
    chooseOtherMunicipality: "Elegir otro municipio",
    errorTitle: "No pudimos descargar los precios",
    errorDetail: "Comprueba tu conexión e inténtalo nuevamente.",
    retry: "Reintentar",

    // Location notices
    locDetected: (mun: string, est: string) =>
      `Ubicación detectada: ${mun}, ${est}`,
    locOutsideMxKeep:
      "Ubicación fuera de México (> 50 km). Se mantiene el municipio actual.",
    locOutsideMxWelcome:
      "No encontramos un municipio en México a menos de 50 km. Búscalo manualmente.",
    locBboxError:
      "No se pudo cargar el índice de ubicación. Elige tu municipio manualmente.",
    locDenied:
      "Permiso de ubicación denegado o sin señal disponible. Usa «Fijar» en el mapa.",
    locUnsupported:
      "Tu navegador no soporta geolocalización. Usa «Fijar» tocando el mapa.",

    // Fuel dropdown
    fuelSelectedAria: (label: string) => `Combustible seleccionado: ${label}`,
    fuelSelectAria: "Seleccionar tipo de combustible",
    fuelDescMagna: "Regular (< 91 oct)",
    fuelDescPremium: "Mayor octanaje (≥ 91)",
    fuelDescDiesel: "Automotriz",
    fromPrice: (p: string) => `desde ${p}`,
    notAvailableShort: "N/D",

    // Map toolbar
    cheapestBtn: "Más barata",
    tankShort: "Tanque",
    locationBtn: "Ubicación",
    locating: "Ubicando…",
    locationTitle: "Detectar y centrar en mi ubicación actual",
    radiusToggleTitle: "Alternar radio de búsqueda entre 2 km y 5 km",
    pinTapMap: "Toca mapa",
    pinMove: "Mover",
    pinSet: "Fijar",
    pinMoveTitle: "Mover punto de referencia",
    pinSetTitle: "Fijar punto de referencia en el mapa",
    pinClearAria: "Quitar punto de referencia",
    mapPinManualTip: "Tu punto (arrástralo para mover)",
    mapPinGpsTip: "Tu ubicación (arrástrala para ajustar)",
    mapCheapestTag: "Más barata",
    clusterTooltip: (n: number, minPrecio: string) =>
      `${n} estaciones aquí · desde ${minPrecio}/L (toca para abrir)`,

    // Station detail
    cheapestBadge: "La más barata",
    perLiter: "por litro",
    closeStationAria: "Cerrar tarjeta de estación",
    distAway: (km: string) => `A ${km} km`,
    outsideRadius: (radio: number) => `fuera del radio (${radio} km)`,
    compareStart: "Comparar",
    compareAdd: "+ A comparativa",
    compareRemove: "Quitar",
    compareMax: "Máx. 4",

    // Comparison flow & panel
    comparePrompt: "Toca otra estación en el mapa para comparar",
    viewCount: (n: number) => `Ver (${n})`,
    cancel: "Cancelar",
    compareListTrigger: (n: number) => `Lista comparativa (${n})`,
    comparisonTitle: (n: number) => `Comparativa (${n}/4)`,
    addAnother: "+ Agregar otra",
    clear: "Limpiar",
    collapseCompareAria: "Contraer comparativa",
    expandCompareAria: "Expandir comparativa",
    minimizeCompareAria: "Minimizar panel de comparativa",
    option1Cheapest: "Opción #1 · La más barata",
    option1Selected: "Opción #1 elegida",
    inLiters: (m: number) => `en ${m} L`,
    yieldLabel: "rendimiento",
    outsideShort: "(fuera)",
    removeStationAria: (name: string) => `Quitar ${name}`,
    noneSellsFuel: (fuel: string) =>
      `Ninguna de las estaciones elegidas vende ${fuel}.`,
    samePriceAs1: "Mismo precio que la #1",
    moreExpensiveThan1: (extra: string, diffL: string) =>
      `Es ${extra} más cara que la #1 · +${diffL}/L`,
    lessLitersThan1: (lessL: string, diffL: string) =>
      `Rinde ${lessL} L menos que la #1 · +${diffL}/L`,
    doesNotSell: (fuel: string) => `No vende ${fuel}`,
    pickSecondPrompt: "+ Toca aquí para elegir una 2.ª estación en el mapa",
    expandMoreStations: (n: number) =>
      `Toca para desplegar ${n} ${n === 1 ? "estación más" : "estaciones más"}`,

    // Calculator
    calcTitle: "Calculadora de tanque",
    closeCalcAria: "Cerrar calculadora",
    byLiters: "Por litros",
    byPesos: "Por pesos",
    litersLabel: "Litros",
    litersSr: "Cantidad en litros",
    pesosSr: "Monto en pesos",
    selectedStation: "Estación seleccionada",
    referencePrefix: "Referencia",
    cheapestInRadius: (km: number) => `La más barata en ${km} km`,
    cheapestInMunicipality: "La más barata del municipio",
    calcBestAlready: "✓ Estás viendo la opción más económica",
    calcSaveMxn: (diff: string, pct: string) =>
      `Ahorras ${diff} (${pct}%) cargando en la más barata`,
    calcMonthly: (m: string) => `${m}/mes cargando 4 veces`,
    calcLessThanRef: (diff: string) =>
      `${diff} menos que la referencia de tu radio`,
    calcMoreLitersBest: (l: string) =>
      `Te rinde +${l} L más en la más barata`,
    calcMoreLitersRef: (l: string) =>
      `Te rinde +${l} L más que la referencia de tu radio`,

    // Price spectrum
    municipalRange: (min: string, max: string, count: number) =>
      `Rango municipal: ${min} – ${max} (${count} est.)`,
    specMin: "Mínimo",
    specAvg: (count: number) => `Promedio · ${count} est.`,
    specMax: "Máximo",
    specAvgTitle: (v: string) => `Promedio: ${v}`,
    specSelection: "Selección:",
    specSpread: (s: string) => `Brecha en tu municipio: ${s}/L`,

    // Location picker modal
    modalAria: "Seleccionar estado y municipio",
    modalTitle: "¿Dónde cargas gasolina?",
    modalSubtitle: "Busca directo tu municipio o explora los 32 estados",
    modalCloseAria: "Cerrar selector de ubicación",
    searchPlaceholder: "Ej. Hermosillo, Zapopan, Tijuana, Benito Juárez…",
    clearSearchAria: "Limpiar búsqueda",
    movePinOnMap: "Mover punto en mapa",
    noSearchMatches: (q: string) =>
      `No encontramos municipios activos que coincidan con «${q}».`,
    recentHeading: "Recientes",
    allStates: "Todos los estados (32)",
    browseAllStates: "Explorar los 32 estados",
  },
  en: {
    skipToContent: "Skip to content",
    offlineBanner:
      "Offline · You can still browse municipalities saved on your device.",
    installApp: "Install app",
    iosInstallTitle: "Install on iPhone / iPad",
    iosInstallAria: "How to install on iPhone or iPad",
    iosInstallPrefix: "In Safari tap",
    iosInstallShare: "Share",
    iosInstallMid: "and choose",
    iosInstallAdd: "“Add to Home Screen”",
    gotIt: "Got it",
    lightModeAria: "Switch to light mode",
    darkModeAria: "Switch to dark mode",
    lightModeTitle: "Light mode",
    darkModeTitle: "Dark mode",
    langGroupAria: "Switch language",
    footerPrefix: "Free open-source civic tool by",
    footerSuffix: "Official CNE / CRE retail fuel prices (MXN/L) updated every 6 hours.",
    freshStale: (fecha: string) =>
      `Data from ${fecha} (recent changes may apply)`,
    freshLive: (fecha: string) => `Updated ${fecha}`,
    routeLinksAria: "Open route in maps app",

    // Welcome & error states
    heroBadge: "32 states · Official CNE prices (MXN/L)",
    heroTitle: "Find the cheapest gas near you before filling up",
    heroBody:
      "Explore official Magna (Regular), Premium, and Diesel prices across Mexico, compare stations in one tap, and calculate your real tank cost in MXN.",
    useMyLocation: "Use my location",
    detectingMunicipality: "Detecting your municipality…",
    searchLocation: "Search municipality or state",
    loadingCatalog: "Loading directory…",
    recentLocations: "Your recent locations",
    noStationsTitle: "No active stations reported today",
    noStationsDetail: (mun: string, est: string) =>
      `CNE has no active retail fuel prices reported in ${mun}, ${est}.`,
    chooseOtherMunicipality: "Choose another municipality",
    errorTitle: "Could not load fuel prices",
    errorDetail: "Check your connection and try again.",
    retry: "Retry",

    // Location notices
    locDetected: (mun: string, est: string) =>
      `Location detected: ${mun}, ${est}`,
    locOutsideMxKeep:
      "Location outside Mexico (> 50 km). Keeping current municipality.",
    locOutsideMxWelcome:
      "No Mexican municipality found within 50 km. Please search manually.",
    locBboxError:
      "Could not load location index. Please select your municipality manually.",
    locDenied:
      "Location permission denied or unavailable. Use “Pin” on the map.",
    locUnsupported:
      "Geolocation is not supported. Use “Pin” to tap a reference point.",

    // Fuel dropdown
    fuelSelectedAria: (label: string) => `Selected fuel: ${label}`,
    fuelSelectAria: "Select fuel type",
    fuelDescMagna: "Regular (< 91 oct)",
    fuelDescPremium: "High octane (≥ 91)",
    fuelDescDiesel: "Automotive diesel",
    fromPrice: (p: string) => `from ${p}`,
    notAvailableShort: "N/A",

    // Map toolbar
    cheapestBtn: "Cheapest",
    tankShort: "Tank",
    locationBtn: "Location",
    locating: "Locating…",
    locationTitle: "Detect and center on my current location",
    radiusToggleTitle: "Toggle search radius between 2 km and 5 km",
    pinTapMap: "Tap map",
    pinMove: "Move",
    pinSet: "Pin",
    pinMoveTitle: "Move reference pin",
    pinSetTitle: "Drop reference pin on map",
    pinClearAria: "Clear reference pin",
    mapPinManualTip: "Your pin (drag to move)",
    mapPinGpsTip: "Your location (drag to adjust)",
    mapCheapestTag: "Cheapest",
    clusterTooltip: (n: number, minPrecio: string) =>
      `${n} stations here · from ${minPrecio}/L (tap to expand)`,

    // Station detail
    cheapestBadge: "Cheapest",
    perLiter: "MXN / liter",
    closeStationAria: "Close station card",
    distAway: (km: string) => `${km} km away`,
    outsideRadius: (radio: number) => `outside radius (${radio} km)`,
    compareStart: "Compare",
    compareAdd: "+ Add to compare",
    compareRemove: "Remove",
    compareMax: "Max 4",

    // Comparison flow & panel
    comparePrompt: "Tap another station on the map to compare",
    viewCount: (n: number) => `View (${n})`,
    cancel: "Cancel",
    compareListTrigger: (n: number) => `Compare list (${n})`,
    comparisonTitle: (n: number) => `Comparison (${n}/4)`,
    addAnother: "+ Add another",
    clear: "Clear",
    collapseCompareAria: "Collapse comparison",
    expandCompareAria: "Expand comparison",
    minimizeCompareAria: "Minimize comparison panel",
    option1Cheapest: "Option #1 · Cheapest",
    option1Selected: "Option #1 selected",
    inLiters: (m: number) => `for ${m} L`,
    yieldLabel: "yield",
    outsideShort: "(outside)",
    removeStationAria: (name: string) => `Remove ${name}`,
    noneSellsFuel: (fuel: string) =>
      `None of the selected stations sell ${fuel}.`,
    samePriceAs1: "Same price as #1",
    moreExpensiveThan1: (extra: string, diffL: string) =>
      `${extra} more than #1 · +${diffL}/L`,
    lessLitersThan1: (lessL: string, diffL: string) =>
      `${lessL} L less than #1 · +${diffL}/L`,
    doesNotSell: (fuel: string) => `Does not sell ${fuel}`,
    pickSecondPrompt: "+ Tap here to pick a 2nd station on the map",
    expandMoreStations: (n: number) =>
      `Tap to show ${n} more ${n === 1 ? "station" : "stations"}`,

    // Calculator
    calcTitle: "Tank calculator",
    closeCalcAria: "Close calculator",
    byLiters: "By liters",
    byPesos: "By MXN $",
    litersLabel: "Liters",
    litersSr: "Fuel volume in liters",
    pesosSr: "Budget in Mexican pesos",
    selectedStation: "Selected station",
    referencePrefix: "Reference",
    cheapestInRadius: (km: number) => `Cheapest within ${km} km`,
    cheapestInMunicipality: "Cheapest in municipality",
    calcBestAlready: "✓ Viewing the lowest-price option",
    calcSaveMxn: (diff: string, pct: string) =>
      `Save ${diff} (${pct}%) at the cheapest station`,
    calcMonthly: (m: string) => `${m}/mo filling up 4 times`,
    calcLessThanRef: (diff: string) =>
      `${diff} less than your radius benchmark`,
    calcMoreLitersBest: (l: string) =>
      `+${l} L more fuel at the cheapest station`,
    calcMoreLitersRef: (l: string) =>
      `+${l} L more than your radius benchmark`,

    // Price spectrum
    municipalRange: (min: string, max: string, count: number) =>
      `Municipal range: ${min} – ${max} (${count} st.)`,
    specMin: "Lowest",
    specAvg: (count: number) => `Average · ${count} st.`,
    specMax: "Highest",
    specAvgTitle: (v: string) => `Average: ${v}`,
    specSelection: "Selected:",
    specSpread: (s: string) => `Municipal spread: ${s}/L`,

    // Location picker modal
    modalAria: "Select state and municipality",
    modalTitle: "Where are you filling up?",
    modalSubtitle: "Search any municipality or browse all 32 Mexican states",
    modalCloseAria: "Close location picker",
    searchPlaceholder: "e.g. Hermosillo, Zapopan, Tijuana, Benito Juárez…",
    clearSearchAria: "Clear search",
    movePinOnMap: "Move pin on map",
    noSearchMatches: (q: string) =>
      `No active municipalities match “${q}”.`,
    recentHeading: "Recent",
    allStates: "All states (32)",
    browseAllStates: "Browse all 32 states",
  },
} as const;

export type Dict = (typeof STRINGS)[Idioma];

export function etiquetaFuel(
  fuel: TipoCombustible,
  lang: Idioma,
  larga = false,
): string {
  if (lang === "en") {
    if (fuel === "magna") return larga ? "Magna (Regular)" : "Magna";
    if (fuel === "premium") return "Premium";
    return "Diesel";
  }
  if (fuel === "magna") return "Magna";
  if (fuel === "premium") return "Premium";
  return "Diésel";
}

export function etiquetaCategoria(cat: Categoria, lang: Idioma): string {
  if (lang === "es") return cat;
  if (cat === "Barato") return "Low";
  if (cat === "Promedio") return "Avg";
  return "High";
}

interface I18nContextValue {
  lang: Idioma;
  setLang: (l: Idioma) => void;
  toggleLang: () => void;
  t: Dict;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ComponentChildren }) {
  const [lang, setLangState] = useState<Idioma>(() => idiomaInicial());

  useEffect(() => {
    aplicarIdioma(lang);
  }, [lang]);

  const setLang = useCallback((next: Idioma) => {
    setLangState(next);
    aplicarIdioma(next);
    guardarIdioma(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: Idioma = prev === "es" ? "en" : "es";
      aplicarIdioma(next);
      guardarIdioma(next);
      return next;
    });
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({ lang, setLang, toggleLang, t: STRINGS[lang] }),
    [lang, setLang, toggleLang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>");
  return ctx;
}

/** Discreet zero-emoji ES | EN toggle placed in the top app bar. */
export function LanguageToggle() {
  const { lang, setLang, t } = useI18n();
  const btn = (activo: boolean) =>
    [
      "rounded-full px-2 py-1 text-[11px] font-semibold tracking-wide transition-colors",
      activo
        ? "bg-brand-600 text-white"
        : "text-ink-500 hover:text-ink-900",
    ].join(" ");

  return (
    <div
      role="group"
      aria-label={t.langGroupAria}
      translate={false}
      className="inline-flex items-center rounded-full border border-sand-300 bg-surface p-0.5"
    >
      <button
        type="button"
        onClick={() => setLang("es")}
        aria-pressed={lang === "es"}
        className={btn(lang === "es")}
      >
        ES
      </button>
      <button
        type="button"
        onClick={() => setLang("en")}
        aria-pressed={lang === "en"}
        className={btn(lang === "en")}
      >
        EN
      </button>
    </div>
  );
}
