import type { FunctionComponent } from "preact";
import { useCallback, useEffect, useMemo, useState } from "preact/hooks";

import { FreshnessBadge } from "@/components/data/FreshnessBadge";
import {
  IconCalculator,
  IconChevronDown,
  IconClose,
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
import type { TipoCombustible } from "@/lib/types";

import {
  ComparisonPanel,
  type EstacionComparada,
} from "@/features/gasolina/ComparisonPanel";
import { FuelCalculator } from "@/features/gasolina/FuelCalculator";
import { LocationPickerModal } from "@/features/gasolina/LocationPickerModal";
import { MapToolbar } from "@/features/gasolina/MapToolbar";
import { PriceSpectrum } from "@/features/gasolina/PriceSpectrum";
import { StationDetail } from "@/features/gasolina/StationDetail";
import type { MarcadorEstacion } from "@/features/gasolina/StationMap";
import { useGasolinaState, type PuntoUsuario } from "@/features/gasolina/useGasolinaState";

interface StationMapProps {
  estaciones: MarcadorEstacion[];
  seleccionadoNumero: string | null;
  comparadasNumeros: string[];
  etiquetasColapsadas: boolean;
  radioKm: number;
  punto: PuntoUsuario | null;
  modoFijar: boolean;
  bottomPadding?: number;
  onSelect: (numero: string) => void;
  onEmptyMapClick: () => void;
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

  if (!MapComp) return <Skeleton className="size-full min-h-[420px]" />;
  return <MapComp {...props} />;
}

const FUELS: TipoCombustible[] = ["magna", "premium", "diesel"];
const CLAVES_UBIC: ("estado" | "municipio")[] = ["estado", "municipio"];

export default function GasolinaPage() {
  const [params, setParams] = useUrlParams();
  const estadoSel = params.get("estado") ?? "";
  const munSel = params.get("municipio") ?? "";

  useUbicacionSync(CLAVES_UBIC);
  const { data: catalogoData, isLoading: cargandoCatalogo } = useCatalogo();
  const catalogo = catalogoData?.estados;
  const [st, dispatch] = useGasolinaState();

  const [modalUbicacion, setModalUbicacion] = useState(false);
  const [sheetCalcMovil, setSheetCalcMovil] = useState(false);
  const [espectroAbierto, setEspectroAbierto] = useState(false);
  const [recientes, setRecientes] = useState<UbicacionReciente[]>(() => leerRecientes());
  const [detectandoGps, setDetectandoGps] = useState(false);
  const [avisoGpsMun, setAvisoGpsMun] = useState<string | null>(null);

  useEffect(() => {
    dispatch({ type: "CHANGE_MUNICIPIO" });
    setSheetCalcMovil(false);
    if (estadoSel && munSel) {
      setRecientes(guardarReciente(estadoSel, munSel));
    }
  }, [estadoSel, munSel, dispatch]);

  // Desktop `/` or `Cmd/Ctrl + K` shortcut to open nationwide location picker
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
        dispatch({
          type: "SET_PUNTO",
          punto: { lat, lng, manual: false, fitTs: Date.now() },
        });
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
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }, [catalogo, dispatch, setParams]);

  const query = useJsonQuery({
    key: `gasolina:${estadoSel}:${munSel}`,
    fetcher: (signal) => obtenerGasolina(estadoSel, munSel, signal),
    enabled: !!estadoSel && !!munSel,
    staleTime: 5 * 60_000,
  });

  const todasEstaciones = useMemo(() => query.data?.datos ?? [], [query.data]);

  const minPorFuel = useMemo(() => {
    const mapa: Partial<Record<TipoCombustible, number>> = {};
    for (const key of FUELS) {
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
      const siguiente = FUELS.find((f) => disponibles.has(f));
      if (siguiente) dispatch({ type: "SET_FUEL", fuel: siguiente });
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

  // Cheapest reference station: prioritizes stations within active radius (falling back to whole municipality)
  const refMasBarata = useMemo(() => {
    if (estacionesConPrecio.length === 0) return null;
    const ordenadas = [...estacionesConPrecio].sort(
      (a, b) => (a[st.fuel] as number) - (b[st.fuel] as number),
    );

    if (st.punto) {
      const enRadio = ordenadas.filter(
        (e) =>
          e.latitud != null &&
          e.longitud != null &&
          distKm(st.punto!.lat, st.punto!.lng, e.latitud, e.longitud) <= st.radioKm,
      );
      if (enRadio.length > 0) {
        return {
          estacion: enRadio[0],
          etiqueta: `La más barata en ${st.radioKm} km`,
        };
      }
    }

    return {
      estacion: ordenadas[0],
      etiqueta: "La más barata del municipio",
    };
  }, [estacionesConPrecio, st.fuel, st.punto, st.radioKm]);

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
        .map((e) => {
          const d =
            st.punto != null
              ? distKm(st.punto.lat, st.punto.lng, e.latitud!, e.longitud!)
              : null;
          return {
            numero: e.numero,
            nombre: e.nombre,
            lat: e.latitud as number,
            lng: e.longitud as number,
            precio: e[st.fuel] as number,
            categoria: categorizar(e[st.fuel] as number, preciosFuel),
            rankPrecio: rankPorNumero.get(e.numero),
            dentroRadio: d != null ? d <= st.radioKm : undefined,
            esMasBarataRef: refMasBarata?.estacion.numero === e.numero,
          };
        }),
    [
      estacionesConPrecio,
      st.fuel,
      preciosFuel,
      rankPorNumero,
      st.punto,
      st.radioKm,
      refMasBarata,
    ],
  );

  // Decoupled comparison items (works identically for stations inside or outside search radius)
  const comparadasItems: EstacionComparada[] = useMemo(() => {
    const res: EstacionComparada[] = [];
    for (const num of st.comparadas) {
      const est = estacionesConPrecio.find((e) => e.numero === num);
      if (!est) continue;
      const d =
        st.punto && est.latitud != null && est.longitud != null
          ? distKm(st.punto.lat, st.punto.lng, est.latitud, est.longitud)
          : null;
      res.push({
        estacion: est,
        precio: est[st.fuel] as number,
        distKm: d,
      });
    }
    return res;
  }, [st.comparadas, estacionesConPrecio, st.fuel, st.punto]);

  const seleccionada = useMemo(
    () =>
      st.seleccionadoNumero
        ? (estacionesConPrecio.find((e) => e.numero === st.seleccionadoNumero) ?? null)
        : null,
    [st.seleccionadoNumero, estacionesConPrecio],
  );

  const seleccionadaCat: Categoria | null =
    seleccionada && seleccionada[st.fuel] != null
      ? categorizar(seleccionada[st.fuel] as number, preciosFuel)
      : null;

  const distanciaSeleccion =
    st.punto && seleccionada?.latitud != null && seleccionada?.longitud != null
      ? distKm(st.punto.lat, st.punto.lng, seleccionada.latitud, seleccionada.longitud)
      : null;

  // Inverted calculator data: Focused station (or initial cheapest in radius) on top, Cheapest below
  const calcData = useMemo(() => {
    if (!refMasBarata) return null;
    const barata = refMasBarata.estacion;
    const foco = seleccionada ?? barata;
    return {
      focoNombre: foco.nombre || foco.numero,
      focoPrecio: foco[st.fuel] as number,
      tieneSeleccionManual: seleccionada != null,
      barataNombre: barata.nombre || barata.numero,
      barataPrecio: barata[st.fuel] as number,
      etiquetaBarata: refMasBarata.etiqueta,
      barataNumero: barata.numero,
    };
  }, [refMasBarata, seleccionada, st.fuel]);

  const resumenTanqueMovil = useMemo(() => {
    const m = st.calc.monto > 0 ? st.calc.monto : st.calc.tipo === "litros" ? 40 : 500;
    return st.calc.tipo === "litros" ? `${m} L` : `$${m}`;
  }, [st.calc]);

  const onSelectEstacion = useCallback(
    (numero: string) => {
      setSheetCalcMovil(false);
      dispatch({ type: "SELECT", numero });
    },
    [dispatch],
  );

  const onEmptyMapClick = useCallback(() => {
    dispatch({ type: "EMPTY_MAP_CLICK" });
  }, [dispatch]);

  const onFijarPunto = useCallback(
    (lat: number, lng: number) =>
      dispatch({
        type: "SET_PUNTO",
        punto: { lat, lng, manual: true, fitTs: Date.now() },
      }),
    [dispatch],
  );

  const enfocarMasBarata = useCallback(() => {
    if (!refMasBarata) return;
    setSheetCalcMovil(false);
    dispatch({ type: "SELECT", numero: refMasBarata.estacion.numero });
  }, [refMasBarata, dispatch]);

  const sinUbicacion = !estadoSel || !munSel;
  const noEncontrado =
    (query.error instanceof ApiError &&
      (query.error.status === 404 || query.error.status === 400)) ||
    (!!query.data && disponibles.size === 0);

  const mostrarPanelComparar =
    st.panelCompararAbierto && comparadasItems.length > 0;

  return (
    <div className="mx-auto w-full max-w-[1520px] px-3 py-2.5 sm:px-5 sm:py-3">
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
        onMoverPuntoEnMapa={() => dispatch({ type: "TOGGLE_MODO_FIJAR" })}
      />

      {avisoGpsMun && (
        <p
          role="status"
          aria-live="polite"
          className="mb-2.5 rounded-xl border border-sand-200 bg-sand-100 px-3.5 py-2 text-xs font-medium text-ink-700"
        >
          {avisoGpsMun}
        </p>
      )}

      {sinUbicacion ? (
        <div className="mx-auto max-w-2xl py-8 sm:py-16">
          <div className="rounded-3xl border border-sand-200 bg-surface p-6 text-center shadow-[var(--shadow-card)] sm:p-10">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:text-brand-200">
              32 estados · Precios vigentes CNE
            </span>
            <h1 className="mt-4 text-balance text-3xl font-semibold text-ink-900 sm:text-4xl">
              Encuentra la gasolina más barata antes de cargar
            </h1>
            <p className="mx-auto mt-2.5 max-w-md text-pretty text-sm text-ink-700 sm:text-base">
              Explora el mapa oficial de Magna, Premium y Diésel en México, compara estaciones con un toque y calcula el costo real de tu tanque.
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
        <div className="space-y-2.5">
          {/* Compact Single-Row Municipality Strip */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setModalUbicacion(true)}
              className="group inline-flex min-w-0 items-center gap-2 rounded-2xl border border-sand-300 bg-surface px-3 py-1.5 text-left shadow-xs transition-colors hover:border-brand-600/50 hover:bg-sand-50"
            >
              <IconPin className="size-4 shrink-0 text-brand-600 dark:text-brand-300" />
              <span className="truncate text-sm font-semibold text-ink-900 sm:text-base">
                {capitalizar(munSel)}, {capitalizar(estadoSel)}
              </span>
              <IconChevronDown className="size-4 shrink-0 text-ink-500 transition-transform group-hover:translate-y-0.5" />
              <kbd className="hidden rounded border border-sand-200 bg-sand-50 px-1.5 py-0.5 font-sans text-[10px] font-medium text-ink-500 lg:inline-block">
                /
              </kbd>
            </button>

            <div className="flex shrink-0 items-center gap-2">
              {query.data && (
                <div className="hidden sm:block">
                  <FreshnessBadge
                    fuente={query.data.fuente}
                    fecha={query.data.fecha_datos}
                  />
                </div>
              )}

              {/* Mobile On-Demand Tank Calculator Trigger */}
              {query.data && calcData && (
                <button
                  type="button"
                  onClick={() => setSheetCalcMovil((v) => !v)}
                  aria-expanded={sheetCalcMovil}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-xs transition-colors lg:hidden",
                    sheetCalcMovil
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-sand-300 bg-surface text-ink-900 hover:bg-sand-100",
                  ].join(" ")}
                >
                  <IconCalculator className="size-3.5" />
                  <span className="tabular">Tanque ({resumenTanqueMovil})</span>
                </button>
              )}
            </div>
          </div>

          {query.isLoading ? (
            <div className="grid gap-3.5 lg:grid-cols-12">
              <div className="lg:col-span-8 xl:col-span-9">
                <Skeleton className="h-[calc(100dvh-7.5rem)] min-h-[460px] w-full" />
              </div>
              <div className="hidden space-y-3 lg:col-span-4 lg:block xl:col-span-3">
                <Skeleton className="h-80 w-full" />
                <Skeleton className="h-14 w-full" />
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
              /* RADICALLY SIMPLIFIED 2-ZONE WORKSPACE:
                 - Mobile: 100% Full-Viewport Map + On-Demand Floating Card / Sheets
                 - Desktop: Protagonist Map (8-9 cols) + Fixed Right Calculator & Comparison Panel (4-3 cols) */
              <div className="grid gap-3.5 lg:grid-cols-12 lg:items-start">
                {/* ZONE 1: PROTAGONIST MAP CANVAS */}
                <div className="min-w-0 lg:col-span-8 xl:col-span-9">
                  <div className="relative h-[calc(100dvh-7.5rem)] min-h-[460px] w-full lg:h-[calc(100dvh-7.25rem)] lg:min-h-[560px]">
                    <LazyStationMap
                      estaciones={marcadores}
                      seleccionadoNumero={st.seleccionadoNumero}
                      comparadasNumeros={st.comparadas}
                      etiquetasColapsadas={st.etiquetasColapsadas}
                      radioKm={st.radioKm}
                      punto={st.punto}
                      modoFijar={st.modoFijar}
                      bottomPadding={
                        typeof window !== "undefined" &&
                        window.innerWidth < 1024 &&
                        (seleccionada || mostrarPanelComparar || sheetCalcMovil)
                          ? 185
                          : 36
                      }
                      onSelect={onSelectEstacion}
                      onEmptyMapClick={onEmptyMapClick}
                      onFijarPunto={onFijarPunto}
                    />

                    {/* Slimmed Floating Top Map Controls */}
                    <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-[400] sm:inset-x-3 sm:top-3">
                      <MapToolbar
                        fuel={st.fuel}
                        disponibles={disponibles}
                        minPorFuel={minPorFuel}
                        radioKm={st.radioKm}
                        modoFijar={st.modoFijar}
                        tienePunto={!!st.punto}
                        comparadasCount={comparadasItems.length}
                        panelCompararAbierto={mostrarPanelComparar}
                        onFuelChange={(fuel) => dispatch({ type: "SET_FUEL", fuel })}
                        onRadioChange={(radioKm) =>
                          dispatch({ type: "SET_RADIO", radioKm })
                        }
                        onToggleFijar={() =>
                          dispatch({ type: "TOGGLE_MODO_FIJAR" })
                        }
                        onUbicarme={(lat, lng, fitTs) =>
                          dispatch({
                            type: "SET_PUNTO",
                            punto: { lat, lng, manual: false, fitTs },
                          })
                        }
                        onQuitarPunto={() => dispatch({ type: "CLEAR_PUNTO" })}
                        onEnfocarMasBarata={enfocarMasBarata}
                        onTogglePanelComparar={() => {
                          setSheetCalcMovil(false);
                          dispatch({
                            type: "SET_PANEL_COMPARAR",
                            abierto: !st.panelCompararAbierto,
                          });
                        }}
                      />
                    </div>

                    {/* SINGLE FLOATING STATION CARD (On-Demand on both Mobile & Web) */}
                    {seleccionada &&
                      seleccionadaCat &&
                      !sheetCalcMovil &&
                      !(
                        mostrarPanelComparar &&
                        typeof window !== "undefined" &&
                        window.innerWidth < 1024
                      ) && (
                        <div className="pb-safe absolute inset-x-2.5 bottom-2.5 z-[400] lg:inset-x-auto lg:bottom-4 lg:left-4 lg:w-[370px] lg:pb-0">
                          <StationDetail
                            estacion={seleccionada}
                            categoria={seleccionadaCat}
                            fuel={st.fuel}
                            distanciaKm={distanciaSeleccion}
                            radioKm={st.radioKm}
                            enComparativa={st.comparadas.includes(
                              seleccionada.numero,
                            )}
                            onToggleComparar={() =>
                              dispatch({
                                type: "TOGGLE_COMPARAR",
                                numero: seleccionada.numero,
                              })
                            }
                            onClose={() => dispatch({ type: "DESELECT" })}
                          />
                        </div>
                      )}

                    {/* MOBILE ON-DEMAND COMPARISON BOTTOM SHEET */}
                    {mostrarPanelComparar && !sheetCalcMovil && (
                      <div className="pb-safe absolute inset-x-2.5 bottom-2.5 z-[410] lg:hidden">
                        <ComparisonPanel
                          items={comparadasItems}
                          radioKm={st.radioKm}
                          fuel={st.fuel}
                          calcTipo={st.calc.tipo}
                          calcMonto={st.calc.monto}
                          variant="sheet"
                          onRemove={(num) =>
                            dispatch({ type: "TOGGLE_COMPARAR", numero: num })
                          }
                          onClear={() => dispatch({ type: "CLEAR_COMPARAR" })}
                          onClosePanel={() =>
                            dispatch({ type: "SET_PANEL_COMPARAR", abierto: false })
                          }
                          onFocusStation={(num) => {
                            dispatch({ type: "SET_PANEL_COMPARAR", abierto: false });
                            dispatch({ type: "SELECT", numero: num });
                          }}
                        />
                      </div>
                    )}

                    {/* MOBILE ON-DEMAND TANK CALCULATOR BOTTOM SHEET */}
                    {sheetCalcMovil && calcData && (
                      <div className="pb-safe absolute inset-x-2.5 bottom-2.5 z-[420] max-h-[82%] space-y-2 overflow-y-auto overscroll-contain rounded-2xl lg:hidden">
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setSheetCalcMovil(false)}
                            aria-label="Cerrar calculadora"
                            className="absolute right-3 top-3 z-10 grid size-7 place-items-center rounded-full border border-sand-200 bg-surface text-ink-500 hover:bg-sand-100 hover:text-ink-900"
                          >
                            <IconClose className="size-3.5" />
                          </button>
                          <FuelCalculator
                            tipo={st.calc.tipo}
                            monto={st.calc.monto}
                            onTipo={(t) => dispatch({ type: "SET_CALC_TIPO", tipo: t })}
                            onMonto={(n) =>
                              dispatch({ type: "SET_CALC_MONTO", monto: n })
                            }
                            focoNombre={calcData.focoNombre}
                            focoPrecio={calcData.focoPrecio}
                            tieneSeleccionManual={calcData.tieneSeleccionManual}
                            barataNombre={calcData.barataNombre}
                            barataPrecio={calcData.barataPrecio}
                            etiquetaBarata={calcData.etiquetaBarata}
                            onEnfocarBarata={enfocarMasBarata}
                          />
                        </div>

                        {kpis && (
                          <div className="rounded-[var(--radius-card)] border border-sand-200 bg-surface shadow-md">
                            <button
                              type="button"
                              onClick={() => setEspectroAbierto((v) => !v)}
                              aria-expanded={espectroAbierto}
                              className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-ink-700"
                            >
                              <span className="tabular truncate">
                                Rango municipal: {formatearPesos(kpis.min)} –{" "}
                                {formatearPesos(kpis.max)} ({kpis.count} est.)
                              </span>
                              <IconChevronDown
                                className={`size-3.5 shrink-0 text-ink-500 transition-transform ${
                                  espectroAbierto ? "rotate-180" : ""
                                }`}
                              />
                            </button>
                            {espectroAbierto && (
                              <div className="border-t border-sand-200 p-1">
                                <PriceSpectrum
                                  min={kpis.min}
                                  prom={kpis.prom}
                                  max={kpis.max}
                                  count={kpis.count}
                                  precioSeleccionado={
                                    seleccionada ? (seleccionada[st.fuel] as number) : null
                                  }
                                  categoriaSeleccionada={seleccionadaCat}
                                  compacto
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* ZONE 2 (DESKTOP RIGHT PANEL — ABOVE THE FOLD):
                    FuelCalculator + On-Demand ComparisonPanel + Collapsible PriceSpectrum */}
                <div className="hidden min-w-0 space-y-3 lg:sticky lg:top-15 lg:col-span-4 lg:block lg:max-h-[calc(100dvh-7.25rem)] lg:overflow-y-auto xl:col-span-3">
                  {mostrarPanelComparar && (
                    <ComparisonPanel
                      items={comparadasItems}
                      radioKm={st.radioKm}
                      fuel={st.fuel}
                      calcTipo={st.calc.tipo}
                      calcMonto={st.calc.monto}
                      variant="panel"
                      onRemove={(num) =>
                        dispatch({ type: "TOGGLE_COMPARAR", numero: num })
                      }
                      onClear={() => dispatch({ type: "CLEAR_COMPARAR" })}
                      onClosePanel={() =>
                        dispatch({ type: "SET_PANEL_COMPARAR", abierto: false })
                      }
                      onFocusStation={(num) =>
                        dispatch({ type: "SELECT", numero: num })
                      }
                    />
                  )}

                  {calcData && (
                    <FuelCalculator
                      tipo={st.calc.tipo}
                      monto={st.calc.monto}
                      onTipo={(t) => dispatch({ type: "SET_CALC_TIPO", tipo: t })}
                      onMonto={(n) => dispatch({ type: "SET_CALC_MONTO", monto: n })}
                      focoNombre={calcData.focoNombre}
                      focoPrecio={calcData.focoPrecio}
                      tieneSeleccionManual={calcData.tieneSeleccionManual}
                      barataNombre={calcData.barataNombre}
                      barataPrecio={calcData.barataPrecio}
                      etiquetaBarata={calcData.etiquetaBarata}
                      onEnfocarBarata={enfocarMasBarata}
                    />
                  )}

                  {/* Secondary Collapsible Municipal Summary (`PriceSpectrum`) */}
                  {kpis && (
                    <div className="rounded-[var(--radius-card)] border border-sand-200 bg-surface shadow-xs">
                      <button
                        type="button"
                        onClick={() => setEspectroAbierto((v) => !v)}
                        aria-expanded={espectroAbierto}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-ink-700 hover:bg-sand-50"
                      >
                        <span className="tabular truncate">
                          Rango municipal: {formatearPesos(kpis.min)} –{" "}
                          {formatearPesos(kpis.max)} ({kpis.count} est.)
                        </span>
                        <IconChevronDown
                          className={`size-3.5 shrink-0 text-ink-500 transition-transform ${
                            espectroAbierto ? "rotate-180" : ""
                          }`}
                        />
                      </button>

                      {espectroAbierto && (
                        <div className="border-t border-sand-200 p-1">
                          <PriceSpectrum
                            min={kpis.min}
                            prom={kpis.prom}
                            max={kpis.max}
                            count={kpis.count}
                            precioSeleccionado={
                              seleccionada ? (seleccionada[st.fuel] as number) : null
                            }
                            categoriaSeleccionada={seleccionadaCat}
                            compacto
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
