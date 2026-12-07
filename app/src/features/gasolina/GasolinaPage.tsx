import type { FunctionComponent } from "preact";
import { useCallback, useEffect, useMemo, useState } from "preact/hooks";

import { FreshnessBadge } from "@/components/data/FreshnessBadge";
import {
  IconCalculator,
  IconChevronDown,
  IconList,
  IconMap,
  IconPin,
  IconSearch,
} from "@/components/ui/icons";
import { ComingSoonState, ErrorState, Skeleton } from "@/components/ui/States";
import { useCatalogo } from "@/hooks/useCatalogo";
import { useJsonQuery } from "@/hooks/useJsonQuery";
import {
  guardarCoordsUsuario,
  guardarReciente,
  leerRecientes,
  useUbicacionSync,
  type UbicacionReciente,
} from "@/hooks/useUbicacion";
import { useUrlParams } from "@/hooks/useUrlParams";
import { obtenerMunicipiosBbox } from "@/lib/api/catalogo";
import { ApiError } from "@/lib/api/client";
import { obtenerGasolina } from "@/lib/api/gasolina";
import { capitalizar, formatearPesos } from "@/lib/format";
import { distKm } from "@/lib/geo";
import { resolverMunicipioPorGps } from "@/lib/geoMunicipio";
import { categorizar, type Categoria } from "@/lib/precios";
import type { EstacionGasolina, TipoCombustible } from "@/lib/types";

import { FuelCalculator } from "@/features/gasolina/FuelCalculator";
import { LocationPickerModal } from "@/features/gasolina/LocationPickerModal";
import { MapToolbar } from "@/features/gasolina/MapToolbar";
import { MobileStationSheet } from "@/features/gasolina/MobileStationSheet";
import { PriceSpectrum } from "@/features/gasolina/PriceSpectrum";
import { StationDetail } from "@/features/gasolina/StationDetail";
import {
  StationListPanel,
  type ItemEstacionLista,
  type OrdenLista,
} from "@/features/gasolina/StationListPanel";
import type { MarcadorEstacion } from "@/features/gasolina/StationMap";
import { useGasolinaState, type PuntoUsuario } from "@/features/gasolina/useGasolinaState";

interface StationMapProps {
  estaciones: MarcadorEstacion[];
  seleccionadoNumero: string | null;
  hoveredNumero?: string | null;
  filtroCategoria: Categoria | null;
  punto: PuntoUsuario | null;
  modoFijar: boolean;
  bottomPadding?: number;
  onSelect: (numero: string) => void;
  onDeselect: () => void;
  onFijarPunto: (lat: number, lng: number) => void;
}

function LazyStationMap(props: StationMapProps) {
  const [MapComp, setMapComp] = useState<FunctionComponent<StationMapProps> | null>(null);

  useEffect(() => {
    let cancelado = false;
    import("@/features/gasolina/StationMap").then((m) => {
      if (!cancelado) setMapComp(() => m.default);
    });
    return () => {
      cancelado = true;
    };
  }, []);

  if (!MapComp) return <Skeleton className="size-full min-h-[380px]" />;
  return <MapComp {...props} />;
}

type VistaMovil = "mapa" | "lista" | "ahorro";

const FUELS: { key: TipoCombustible; label: string }[] = [
  { key: "magna", label: "Magna" },
  { key: "premium", label: "Premium" },
  { key: "diesel", label: "Diésel" },
];
const CLAVES_UBIC: ("estado" | "municipio")[] = ["estado", "municipio"];
const TANK_QUICK_LITERS = [20, 40, 60];

export default function GasolinaPage() {
  const [params, setParams] = useUrlParams();
  const estadoSel = params.get("estado") ?? "";
  const munSel = params.get("municipio") ?? "";

  useUbicacionSync(CLAVES_UBIC);
  const { data: catalogoData, isLoading: cargandoCatalogo } = useCatalogo();
  const catalogo = catalogoData?.estados;
  const [st, dispatch] = useGasolinaState();

  const [modalUbicacion, setModalUbicacion] = useState(false);
  const [vistaMovil, setVistaMovil] = useState<VistaMovil>("mapa");
  const [ordenLista, setOrdenLista] = useState<OrdenLista>("precio");
  const [hoveredNumero, setHoveredNumero] = useState<string | null>(null);
  const [recientes, setRecientes] = useState<UbicacionReciente[]>(() => leerRecientes());
  const [detectandoGps, setDetectandoGps] = useState(false);
  const [avisoGpsMun, setAvisoGpsMun] = useState<string | null>(null);

  // Record active municipality in recents & reset per-city transient state
  useEffect(() => {
    dispatch({ type: "CHANGE_MUNICIPIO" });
    setHoveredNumero(null);
    if (estadoSel && munSel) {
      setRecientes(guardarReciente(estadoSel, munSel));
    }
  }, [estadoSel, munSel, dispatch]);

  // Switch default sort to detour-aware "Mejor cerca" automatically when GPS/pin is placed
  useEffect(() => {
    if (st.punto) setOrdenLista("balance");
    else setOrdenLista("precio");
  }, [st.punto]);

  // Desktop `/` or `Cmd/Ctrl + K` shortcut to open nationwide search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const enInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setModalUbicacion((v) => !v);
      } else if (!enInput && e.key === "/") {
        e.preventDefault();
        setModalUbicacion(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!avisoGpsMun) return;
    const t = window.setTimeout(() => setAvisoGpsMun(null), 6000);
    return () => window.clearTimeout(t);
  }, [avisoGpsMun]);

  const detectarMunicipioPorGps = useCallback(() => {
    if (!navigator.geolocation) {
      setAvisoGpsMun("Tu navegador no soporta geolocalización.");
      return;
    }
    setDetectandoGps(true);
    setAvisoGpsMun(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        guardarCoordsUsuario(lat, lng);
        dispatch({ type: "SET_PUNTO", punto: { lat, lng, manual: false } });
        try {
          const bboxRes = await obtenerMunicipiosBbox();
          const encontrado = resolverMunicipioPorGps(
            lat,
            lng,
            bboxRes.municipios,
            catalogo,
          );
          if (encontrado) {
            setParams({ estado: encontrado.estado, municipio: encontrado.municipio });
          } else {
            setAvisoGpsMun(
              "No encontramos un municipio cercano en México. Búscalo manualmente.",
            );
          }
        } catch {
          setAvisoGpsMun("No se pudo cargar el índice GPS. Elige tu municipio manualmente.");
        } finally {
          setDetectandoGps(false);
        }
      },
      () => {
        setDetectandoGps(false);
        setAvisoGpsMun("Permiso de ubicación denegado o sin señal GPS.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [catalogo, dispatch, setParams]);

  const query = useJsonQuery({
    key: `gasolina:${estadoSel}:${munSel}`,
    fetcher: (signal) => obtenerGasolina(estadoSel, munSel, signal),
    enabled: !!estadoSel && !!munSel,
    staleTime: 5 * 60_000,
  });

  const todasEstaciones = useMemo(() => query.data?.datos ?? [], [query.data]);

  // Available fuels + minimum price per fuel for live segmented tabs
  const minPorFuel = useMemo(() => {
    const mapa: Partial<Record<TipoCombustible, number>> = {};
    for (const { key } of FUELS) {
      let min = Infinity;
      for (const e of todasEstaciones) {
        const val = e[key];
        if (val != null && !Number.isNaN(val) && val < min) min = val;
      }
      if (Number.isFinite(min)) mapa[key] = min;
    }
    return mapa;
  }, [todasEstaciones]);

  const disponibles = useMemo(
    () => new Set<TipoCombustible>(Object.keys(minPorFuel) as TipoCombustible[]),
    [minPorFuel],
  );

  useEffect(() => {
    if (disponibles.size > 0 && !disponibles.has(st.fuel)) {
      const siguiente = FUELS.find((f) => disponibles.has(f.key));
      if (siguiente) dispatch({ type: "SET_FUEL", fuel: siguiente.key });
    }
  }, [disponibles, st.fuel, dispatch]);

  const estacionesConPrecio = useMemo(
    () =>
      todasEstaciones.filter(
        (e) => e[st.fuel] != null && !Number.isNaN(e[st.fuel]!),
      ),
    [todasEstaciones, st.fuel],
  );

  const preciosFuel = useMemo(
    () => estacionesConPrecio.map((e) => e[st.fuel] as number),
    [estacionesConPrecio, st.fuel],
  );

  const kpis = useMemo(() => {
    if (preciosFuel.length === 0) return null;
    const suma = preciosFuel.reduce((a, b) => a + b, 0);
    return {
      prom: suma / preciosFuel.length,
      min: Math.min(...preciosFuel),
      max: Math.max(...preciosFuel),
      count: preciosFuel.length,
    };
  }, [preciosFuel]);

  const litrosRef = useMemo(() => {
    if (st.calc.tipo === "litros" && st.calc.monto > 0) return st.calc.monto;
    if (st.calc.tipo === "pesos" && st.calc.monto > 0 && kpis) {
      return Math.max(10, Math.round(st.calc.monto / kpis.prom));
    }
    return 40;
  }, [st.calc, kpis]);

  // Price rank map (1 = cheapest) so top stations show capsules on the map
  const rankPorNumero = useMemo(() => {
    const ordenadas = [...estacionesConPrecio].sort(
      (a, b) => (a[st.fuel] as number) - (b[st.fuel] as number),
    );
    const r = new Map<string, number>();
    ordenadas.forEach((e, idx) => r.set(e.numero, idx + 1));
    return r;
  }, [estacionesConPrecio, st.fuel]);

  const marcadores: MarcadorEstacion[] = useMemo(
    () =>
      estacionesConPrecio
        .filter((e) => e.latitud != null && e.longitud != null)
        .map((e) => ({
          numero: e.numero,
          nombre: e.nombre,
          lat: e.latitud as number,
          lng: e.longitud as number,
          precio: e[st.fuel] as number,
          categoria: categorizar(e[st.fuel] as number, preciosFuel),
          rankPrecio: rankPorNumero.get(e.numero),
        })),
    [estacionesConPrecio, st.fuel, preciosFuel, rankPorNumero],
  );

  // Unified enriched list sorted by Price, Distance, or Smart Balance (price + 0.18 MXN/km detour)
  const listaOrdenada: ItemEstacionLista[] = useMemo(() => {
    const maxRef = kpis?.max ?? 0;
    const enriquecidas: ItemEstacionLista[] = estacionesConPrecio.map((e) => {
      const precio = e[st.fuel] as number;
      const d =
        st.punto && e.latitud != null && e.longitud != null
          ? distKm(st.punto.lat, st.punto.lng, e.latitud, e.longitud)
          : null;
      const ahorro = maxRef > precio ? (maxRef - precio) * litrosRef : null;
      return {
        numero: e.numero,
        nombre: e.nombre || e.numero,
        direccion: e.direccion || "",
        precio,
        categoria: categorizar(precio, preciosFuel),
        distKm: d,
        ahorroTanqueMxn: ahorro,
        lat: e.latitud,
        lng: e.longitud,
      };
    });

    if (ordenLista === "cercania" && st.punto) {
      return enriquecidas.sort((a, b) => (a.distKm ?? 9999) - (b.distKm ?? 9999));
    }
    if (ordenLista === "balance" && st.punto) {
      return enriquecidas.sort((a, b) => {
        const scoreA = a.precio + (a.distKm ?? 50) * 0.18;
        const scoreB = b.precio + (b.distKm ?? 50) * 0.18;
        return scoreA - scoreB;
      });
    }
    return enriquecidas.sort((a, b) => a.precio - b.precio);
  }, [estacionesConPrecio, st.fuel, st.punto, preciosFuel, kpis, litrosRef, ordenLista]);

  // Carousel list for mobile map bottom sheet (only mapped stations matching active category filter)
  const carruselMapa = useMemo(() => {
    const base = listaOrdenada.filter(
      (it) =>
        it.lat != null &&
        it.lng != null &&
        (st.filtroCategoria === null || it.categoria === st.filtroCategoria),
    );
    return base.slice(0, 15);
  }, [listaOrdenada, st.filtroCategoria]);

  const indiceCarrusel = useMemo(() => {
    if (carruselMapa.length === 0) return 0;
    if (!st.seleccionadoNumero) return 0;
    const idx = carruselMapa.findIndex((x) => x.numero === st.seleccionadoNumero);
    return idx >= 0 ? idx : 0;
  }, [carruselMapa, st.seleccionadoNumero]);

  const buscarEstacion = useCallback(
    (numero: string | null): EstacionGasolina | null =>
      numero ? (todasEstaciones.find((e) => e.numero === numero) ?? null) : null,
    [todasEstaciones],
  );

  // Active station for mobile sheet (either explicitly selected pin or #1 in carousel)
  const estacionSheetMovil = useMemo(() => {
    if (st.seleccionadoNumero) {
      const explicita = buscarEstacion(st.seleccionadoNumero);
      if (explicita && explicita[st.fuel] != null) return explicita;
    }
    const primero = carruselMapa[0];
    return primero ? buscarEstacion(primero.numero) : null;
  }, [st.seleccionadoNumero, st.fuel, carruselMapa, buscarEstacion]);

  const seleccionada = buscarEstacion(st.seleccionadoNumero);
  const focoEspectro = buscarEstacion(hoveredNumero ?? st.seleccionadoNumero);
  const precioFoco = focoEspectro?.[st.fuel] ?? null;
  const catFoco: Categoria | null =
    precioFoco != null ? categorizar(precioFoco, preciosFuel) : null;

  const seleccionadaCat: Categoria | null =
    seleccionada && seleccionada[st.fuel] != null
      ? categorizar(seleccionada[st.fuel] as number, preciosFuel)
      : null;

  const distanciaSeleccion =
    st.punto && seleccionada?.latitud != null && seleccionada?.longitud != null
      ? distKm(st.punto.lat, st.punto.lng, seleccionada.latitud, seleccionada.longitud)
      : null;

  const ahorroSeleccion =
    kpis && seleccionada && seleccionada[st.fuel] != null
      ? Math.max(0, (kpis.max - (seleccionada[st.fuel] as number)) * litrosRef)
      : null;

  const calc = useMemo(() => {
    if (estacionesConPrecio.length === 0) return null;
    const ordenadas = [...estacionesConPrecio].sort(
      (a, b) => (a[st.fuel] as number) - (b[st.fuel] as number),
    );
    const barata = ordenadas[0];
    const cara = ordenadas[ordenadas.length - 1];

    const baseE =
      (st.baseNumero &&
        estacionesConPrecio.find((e) => e.numero === st.baseNumero)) ||
      barata;
    const refE =
      (st.seleccionadoNumero &&
        estacionesConPrecio.find((e) => e.numero === st.seleccionadoNumero)) ||
      cara;

    const mismaBaseRef = refE.numero === baseE.numero;
    return {
      baseNombre: baseE.nombre,
      basePrecio: baseE[st.fuel] as number,
      esBase: !!st.baseNumero,
      refNombre: mismaBaseRef ? null : refE.nombre,
      refPrecio: mismaBaseRef ? null : (refE[st.fuel] as number),
      refEsSeleccion: !!st.seleccionadoNumero,
    };
  }, [estacionesConPrecio, st.fuel, st.baseNumero, st.seleccionadoNumero]);

  const onSelectEstacion = useCallback(
    (n: string, irAMapa = false) => {
      dispatch({ type: "SELECT", numero: n });
      if (irAMapa) setVistaMovil("mapa");
    },
    [dispatch],
  );
  const onDeselectEstacion = useCallback(() => dispatch({ type: "DESELECT" }), [dispatch]);
  const onFijarPunto = useCallback(
    (lat: number, lng: number) =>
      dispatch({ type: "SET_PUNTO", punto: { lat, lng, manual: true } }),
    [dispatch],
  );

  function irACarrusel(delta: number) {
    if (carruselMapa.length === 0) return;
    const nextIdx = (indiceCarrusel + delta + carruselMapa.length) % carruselMapa.length;
    dispatch({ type: "SELECT", numero: carruselMapa[nextIdx].numero });
  }

  const sinUbicacion = !estadoSel || !munSel;
  const noEncontrado =
    (query.error instanceof ApiError &&
      (query.error.status === 404 || query.error.status === 400)) ||
    (!!query.data && disponibles.size === 0);

  const etiquetaOrdenMovil =
    ordenLista === "balance" && st.punto
      ? "mejor opción cerca"
      : ordenLista === "cercania" && st.punto
        ? "más cercanas"
        : "más baratas";

  return (
    <div className="mx-auto w-full max-w-[1440px] px-3 py-3 sm:px-5 sm:py-4">
      {/* Location Picker Sheet / Command Palette */}
      <LocationPickerModal
        abierto={modalUbicacion}
        catalogo={catalogo}
        estadoActual={estadoSel}
        municipioActual={munSel}
        recientes={recientes}
        detectandoGps={detectandoGps}
        onClose={() => setModalUbicacion(false)}
        onSelect={(estado, municipio) => setParams({ estado, municipio })}
        onDetectarGps={detectarMunicipioPorGps}
      />

      {avisoGpsMun && (
        <p
          role="status"
          aria-live="polite"
          className="mb-3 rounded-xl border border-sand-200 bg-sand-100 px-3.5 py-2 text-xs font-medium text-ink-700"
        >
          {avisoGpsMun}
        </p>
      )}

      {sinUbicacion ? (
        /* Editorial Welcome Experience — 1-tap GPS or 1-tap Unified Search */
        <div className="mx-auto max-w-2xl py-8 sm:py-16">
          <div className="rounded-3xl border border-sand-200 bg-surface p-6 text-center shadow-[var(--shadow-card)] sm:p-10">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:text-brand-200">
              32 estados · Precios vigentes CNE
            </span>
            <h1 className="mt-4 text-balance text-3xl font-semibold text-ink-900 sm:text-4xl">
              Encuentra la gasolina más barata antes de cargar
            </h1>
            <p className="mx-auto mt-2.5 max-w-md text-pretty text-sm text-ink-700 sm:text-base">
              Compara Magna, Premium y Diésel por estación en todo México, calcula tu ahorro real por tanque y abre ruta en un toque.
            </p>

            <div className="mt-6 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={detectarMunicipioPorGps}
                disabled={detectandoGps}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-50"
              >
                <IconPin className="size-4" />
                {detectandoGps ? "Detectando tu municipio…" : "Usar mi ubicación GPS"}
              </button>

              <button
                type="button"
                onClick={() => setModalUbicacion(true)}
                disabled={cargandoCatalogo}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-sand-300 bg-sand-50 px-6 py-3 text-sm font-semibold text-ink-900 transition-colors hover:bg-sand-100"
              >
                <IconSearch className="size-4 text-ink-500" />
                {cargandoCatalogo ? "Cargando catálogo…" : "Buscar municipio o estado"}
              </button>
            </div>

            {recientes.length > 0 && (
              <div className="mt-6 border-t border-sand-200 pt-5">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                  Tus ubicaciones recientes
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {recientes.map((r) => (
                    <button
                      key={`${r.estado}:${r.municipio}`}
                      type="button"
                      onClick={() =>
                        setParams({ estado: r.estado, municipio: r.municipio })
                      }
                      className="rounded-full border border-sand-300 bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-700 hover:bg-sand-100"
                    >
                      {capitalizar(r.municipio)}, {capitalizar(r.estado)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Active Municipality Control Bar + Responsive Workspace */
        <div className="space-y-3">
          {/* Top Unified Control Strip */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setModalUbicacion(true)}
                className="group inline-flex min-w-0 items-center gap-2 rounded-2xl border border-sand-300 bg-surface px-3.5 py-2 text-left shadow-xs transition-colors hover:border-brand-600/50 hover:bg-sand-50"
              >
                <IconPin className="size-4 shrink-0 text-brand-600 dark:text-brand-300" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink-900 sm:text-base">
                    {capitalizar(munSel)}, {capitalizar(estadoSel)}
                  </span>
                </span>
                <IconChevronDown className="size-4 shrink-0 text-ink-500 transition-transform group-hover:translate-y-0.5" />
                <kbd className="hidden rounded border border-sand-200 bg-sand-50 px-1.5 py-0.5 font-sans text-[10px] font-medium text-ink-500 lg:inline-block">
                  /
                </kbd>
              </button>

              {query.data && (
                <div className="shrink-0">
                  <FreshnessBadge
                    fuente={query.data.fuente}
                    fecha={query.data.fecha_datos}
                  />
                </div>
              )}
            </div>

            {/* Live Fuel Switcher (with min price inside each pill!) + Tank Size Quick Chip */}
            {query.data && disponibles.size > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="flex flex-1 items-center gap-1 rounded-2xl border border-sand-200 bg-surface p-1 shadow-xs sm:flex-initial"
                  role="group"
                  aria-label="Tipo de combustible"
                >
                  {FUELS.map((f) => {
                    const disp = disponibles.has(f.key);
                    const activo = st.fuel === f.key;
                    const minP = minPorFuel[f.key];
                    return (
                      <button
                        key={f.key}
                        type="button"
                        disabled={!disp}
                        aria-pressed={activo}
                        onClick={() => dispatch({ type: "SET_FUEL", fuel: f.key })}
                        className={[
                          "flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors sm:flex-initial sm:px-3.5",
                          "disabled:cursor-not-allowed disabled:opacity-35",
                          activo
                            ? "bg-brand-600 text-white shadow-xs"
                            : "text-ink-700 hover:bg-sand-100",
                        ].join(" ")}
                      >
                        <span>{f.label}</span>
                        {minP != null && (
                          <span
                            className={[
                              "tabular hidden text-[11px] xs:inline sm:inline",
                              activo ? "text-white/90" : "text-price-low",
                            ].join(" ")}
                          >
                            ${minP.toFixed(2)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Quick tank size presets on desktop/tablet */}
                <div
                  className="hidden items-center gap-1 rounded-2xl border border-sand-200 bg-surface p-1 sm:flex"
                  role="group"
                  aria-label="Tamaño de tanque para cálculo de ahorro"
                >
                  <span className="px-2 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                    Tanque
                  </span>
                  {TANK_QUICK_LITERS.map((l) => {
                    const activo = st.calc.tipo === "litros" && st.calc.monto === l;
                    return (
                      <button
                        key={l}
                        type="button"
                        onClick={() => {
                          if (st.calc.tipo !== "litros") {
                            dispatch({ type: "SET_CALC_TIPO", tipo: "litros" });
                          }
                          dispatch({ type: "SET_CALC_MONTO", monto: l });
                        }}
                        className={[
                          "tabular rounded-xl px-2.5 py-1 text-xs font-semibold transition-colors",
                          activo
                            ? "bg-sand-200 text-ink-900"
                            : "text-ink-500 hover:bg-sand-100 hover:text-ink-900",
                        ].join(" ")}
                      >
                        {l}L
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Loading / Empty / Error / Workspace States */}
          {query.isLoading ? (
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-5 xl:col-span-4">
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-80 w-full" />
              </div>
              <div className="lg:col-span-7 xl:col-span-8">
                <Skeleton className="h-[460px] w-full lg:h-[calc(100dvh-8.5rem)]" />
              </div>
            </div>
          ) : noEncontrado ? (
            <ComingSoonState
              titulo="Sin estaciones activas reportadas hoy"
              detalle={`La CNE no registra estaciones con precios vigentes en ${capitalizar(
                munSel,
              )}, ${capitalizar(estadoSel)}.`}
              accion={
                <button
                  type="button"
                  onClick={() => setModalUbicacion(true)}
                  className="rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Elegir otro municipio
                </button>
              }
            />
          ) : query.isError ? (
            <ErrorState
              titulo="No pudimos descargar los precios"
              detalle="Comprueba tu conexión e inténtalo nuevamente."
              accion={
                <button
                  type="button"
                  onClick={() => query.refetch()}
                  className="rounded-full bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Reintentar
                </button>
              }
            />
          ) : (
            query.data && (
              <>
                {/* MOBILE VIEW SWITCHER (`< lg`): Mapa | Ranking | Ahorro */}
                <div
                  className="grid grid-cols-3 gap-1 rounded-2xl border border-sand-200 bg-surface p-1 shadow-xs lg:hidden"
                  role="tablist"
                  aria-label="Vista en dispositivo móvil"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={vistaMovil === "mapa"}
                    onClick={() => setVistaMovil("mapa")}
                    className={[
                      "inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors",
                      vistaMovil === "mapa"
                        ? "bg-brand-600 text-white shadow-xs"
                        : "text-ink-700 hover:bg-sand-100",
                    ].join(" ")}
                  >
                    <IconMap className="size-4" />
                    Mapa
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={vistaMovil === "lista"}
                    onClick={() => setVistaMovil("lista")}
                    className={[
                      "inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors",
                      vistaMovil === "lista"
                        ? "bg-brand-600 text-white shadow-xs"
                        : "text-ink-700 hover:bg-sand-100",
                    ].join(" ")}
                  >
                    <IconList className="size-4" />
                    Ranking ({estacionesConPrecio.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={vistaMovil === "ahorro"}
                    onClick={() => setVistaMovil("ahorro")}
                    className={[
                      "inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors",
                      vistaMovil === "ahorro"
                        ? "bg-brand-600 text-white shadow-xs"
                        : "text-ink-700 hover:bg-sand-100",
                    ].join(" ")}
                  >
                    <IconCalculator className="size-4" />
                    Ahorro
                  </button>
                </div>

                {/* MAIN RESPONSIVE WORKSPACE */}
                <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
                  {/* LEFT RAIL ON DESKTOP / LISTA & AHORRO VIEWS ON MOBILE */}
                  <div
                    className={[
                      "min-w-0 space-y-3.5 lg:col-span-5 xl:col-span-4",
                      vistaMovil === "mapa" ? "hidden lg:block" : "block",
                    ].join(" ")}
                  >
                    {kpis && (
                      <PriceSpectrum
                        min={kpis.min}
                        prom={kpis.prom}
                        max={kpis.max}
                        count={kpis.count}
                        precioSeleccionado={precioFoco}
                        categoriaSeleccionada={catFoco}
                        compacto
                      />
                    )}

                    {/* Ranking list: visible on Desktop + Mobile 'lista' tab */}
                    <div className={vistaMovil === "ahorro" ? "hidden lg:block" : "block"}>
                      <StationListPanel
                        items={listaOrdenada}
                        orden={ordenLista}
                        tienePunto={!!st.punto}
                        seleccionadoId={st.seleccionadoNumero}
                        litrosTanque={litrosRef}
                        mostrarBotonMapa={vistaMovil === "lista"}
                        onOrdenChange={setOrdenLista}
                        onSelect={onSelectEstacion}
                        onHover={setHoveredNumero}
                      />
                    </div>

                    {/* Calculator + Detail: visible on Desktop + Mobile 'ahorro' tab */}
                    <div
                      className={[
                        "space-y-3.5",
                        vistaMovil === "lista" ? "hidden lg:block" : "block",
                      ].join(" ")}
                    >
                      {calc && (
                        <FuelCalculator
                          tipo={st.calc.tipo}
                          monto={st.calc.monto}
                          onTipo={(t) => dispatch({ type: "SET_CALC_TIPO", tipo: t })}
                          onMonto={(n) => dispatch({ type: "SET_CALC_MONTO", monto: n })}
                          baseNombre={calc.baseNombre}
                          basePrecio={calc.basePrecio}
                          esBase={calc.esBase}
                          onResetBase={() => dispatch({ type: "RESET_BASE" })}
                          refNombre={calc.refNombre}
                          refPrecio={calc.refPrecio}
                          refEsSeleccion={calc.refEsSeleccion}
                        />
                      )}

                      <div className="lg:hidden">
                        <StationDetail
                          estacion={seleccionada ?? estacionSheetMovil}
                          categoria={
                            seleccionadaCat ??
                            (estacionSheetMovil && estacionSheetMovil[st.fuel] != null
                              ? categorizar(
                                  estacionSheetMovil[st.fuel] as number,
                                  preciosFuel,
                                )
                              : null)
                          }
                          fuel={st.fuel}
                          distanciaKm={distanciaSeleccion}
                          ahorroTanqueMxn={ahorroSeleccion}
                          litrosRef={litrosRef}
                          esBase={
                            !!st.seleccionadoNumero &&
                            st.baseNumero === st.seleccionadoNumero
                          }
                          onFijarBase={() =>
                            st.seleccionadoNumero &&
                            dispatch({ type: "SET_BASE", numero: st.seleccionadoNumero })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {/* RIGHT STICKY MAP CANVAS ON DESKTOP / FULL VIEWPORT MAP + SHEET ON MOBILE */}
                  <div
                    className={[
                      "min-w-0 lg:sticky lg:top-16 lg:col-span-7 xl:col-span-8",
                      vistaMovil !== "mapa" ? "hidden lg:block" : "block",
                    ].join(" ")}
                  >
                    <div className="relative h-[calc(100dvh-13.25rem)] min-h-[410px] w-full lg:h-[calc(100dvh-8.25rem)] lg:min-h-[560px]">
                      <LazyStationMap
                        estaciones={marcadores}
                        seleccionadoNumero={st.seleccionadoNumero}
                        hoveredNumero={hoveredNumero}
                        filtroCategoria={st.filtroCategoria}
                        punto={st.punto}
                        modoFijar={st.modoFijar}
                        bottomPadding={
                          typeof window !== "undefined" &&
                          window.innerWidth < 1024 &&
                          estacionSheetMovil
                            ? 185
                            : 32
                        }
                        onSelect={(num) => onSelectEstacion(num, false)}
                        onDeselect={onDeselectEstacion}
                        onFijarPunto={onFijarPunto}
                      />

                      {/* Floating Top Map Controls */}
                      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-[400] sm:inset-x-3.5 sm:top-3.5">
                        <MapToolbar
                          filtroCategoria={st.filtroCategoria}
                          onToggleFiltro={(c) =>
                            dispatch({ type: "TOGGLE_FILTRO", categoria: c })
                          }
                          modoFijar={st.modoFijar}
                          tienePunto={!!st.punto}
                          onToggleFijar={() => dispatch({ type: "TOGGLE_MODO_FIJAR" })}
                          onUbicarme={(lat, lng, manual) =>
                            dispatch({
                              type: "SET_PUNTO",
                              punto: { lat, lng, manual },
                            })
                          }
                          onQuitarPunto={() => dispatch({ type: "CLEAR_PUNTO" })}
                        />
                      </div>

                      {/* MOBILE FLOATING SWIPEABLE STATION CAROUSEL SHEET */}
                      {estacionSheetMovil && estacionSheetMovil[st.fuel] != null && (
                        <div className="pb-safe absolute inset-x-2.5 bottom-2 z-[400] lg:hidden">
                          <MobileStationSheet
                            estacion={estacionSheetMovil}
                            categoria={categorizar(
                              estacionSheetMovil[st.fuel] as number,
                              preciosFuel,
                            )}
                            fuel={st.fuel}
                            indice={indiceCarrusel}
                            total={Math.max(1, carruselMapa.length)}
                            etiquetaOrden={etiquetaOrdenMovil}
                            distanciaKm={
                              st.punto &&
                              estacionSheetMovil.latitud != null &&
                              estacionSheetMovil.longitud != null
                                ? distKm(
                                    st.punto.lat,
                                    st.punto.lng,
                                    estacionSheetMovil.latitud,
                                    estacionSheetMovil.longitud,
                                  )
                                : null
                            }
                            ahorroTanqueMxn={
                              kpis
                                ? Math.max(
                                    0,
                                    (kpis.max -
                                      (estacionSheetMovil[st.fuel] as number)) *
                                      litrosRef,
                                  )
                                : null
                            }
                            litrosTanque={litrosRef}
                            onPrev={() => irACarrusel(-1)}
                            onNext={() => irACarrusel(1)}
                          />
                        </div>
                      )}

                      {/* DESKTOP FLOATING STATION DETAIL CARD */}
                      {seleccionada && (
                        <div className=" hidden max-w-sm lg:absolute lg:bottom-4 lg:left-4 lg:z-[400] lg:block">
                          <StationDetail
                            estacion={seleccionada}
                            categoria={seleccionadaCat}
                            fuel={st.fuel}
                            distanciaKm={distanciaSeleccion}
                            ahorroTanqueMxn={ahorroSeleccion}
                            litrosRef={litrosRef}
                            esBase={
                              !!st.seleccionadoNumero &&
                              st.baseNumero === st.seleccionadoNumero
                            }
                            onFijarBase={() =>
                              st.seleccionadoNumero &&
                              dispatch({
                                type: "SET_BASE",
                                numero: st.seleccionadoNumero,
                              })
                            }
                            onClose={onDeselectEstacion}
                          />
                        </div>
                      )}
                    </div>

                    {estacionesConPrecio.length > marcadores.length && (
                      <p className="mt-1.5 text-right text-[11px] text-ink-500">
                        {marcadores.length} de {estacionesConPrecio.length} estaciones con pin en mapa · todas incluidas en el ranking{" "}
                        {kpis ? `(prom. ${formatearPesos(kpis.prom)})` : ""}.
                      </p>
                    )}
                  </div>
                </div>
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}
