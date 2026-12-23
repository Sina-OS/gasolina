import type { FunctionComponent } from "preact";
import { useCallback, useEffect, useMemo, useState } from "preact/hooks";

import { FreshnessBadge } from "@/components/data/FreshnessBadge";
import {
  IconChevronDown,
  IconCompare,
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
import {
  capitalizar,
  formatearNombreEstacion,
  formatearPesos,
} from "@/lib/format";
import { distKm } from "@/lib/geo";
import { resolverMunicipioPorGps } from "@/lib/geoMunicipio";
import { useI18n } from "@/lib/i18n";
import { categorizar, type Categoria } from "@/lib/precios";
import type { TipoCombustible } from "@/lib/types";

import {
  ComparisonPanel,
  type EstacionComparada,
  type EstacionSinCombustible,
} from "@/features/gasolina/ComparisonPanel";
import { FuelCalculator } from "@/features/gasolina/FuelCalculator";
import { FuelDropdown } from "@/features/gasolina/FuelDropdown";
import { LocationPickerModal } from "@/features/gasolina/LocationPickerModal";
import { MapToolbar } from "@/features/gasolina/MapToolbar";
import { PriceSpectrum } from "@/features/gasolina/PriceSpectrum";
import { StationDetail } from "@/features/gasolina/StationDetail";
import type { MarcadorEstacion } from "@/features/gasolina/StationMap";
import {
  MAX_COMPARADAS,
  useGasolinaState,
  type PreviewMapa,
  type PuntoUsuario,
} from "@/features/gasolina/useGasolinaState";

interface StationMapProps {
  municipioKey: string;
  estaciones: MarcadorEstacion[];
  seleccionadoNumero: string | null;
  previewMapa: PreviewMapa | null;
  rankComparadaPorNumero: Record<string, number>;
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

function esVistaMovil(): boolean {
  return typeof window !== "undefined" && window.innerWidth < 1024;
}

type AvisoGps =
  | { kind: "detected"; municipio: string; estado: string; ts: number }
  | { kind: "out_of_mexico"; ts: number }
  | { kind: "bbox_error"; ts: number }
  | { kind: "denied"; ts: number }
  | { kind: "unsupported"; ts: number }
  | null;

export default function GasolinaPage() {
  const { t } = useI18n();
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
  const [avisoGps, setAvisoGps] = useState<AvisoGps>(null);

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
    if (!avisoGps) return;
    const duracionMs = avisoGps.kind === "detected" ? 2660 : 4260;
    const timer = window.setTimeout(() => setAvisoGps(null), duracionMs);
    return () => window.clearTimeout(timer);
  }, [avisoGps]);

  const detectarMunicipioPorGps = useCallback(() => {
    if (!navigator.geolocation) {
      setAvisoGps({ kind: "unsupported", ts: Date.now() });
      return;
    }
    setDetectandoGps(true);
    setAvisoGps(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        try {
          const bboxRes = await obtenerMunicipiosBbox();
          const encontrado = resolverMunicipioPorGps(
            lat,
            lng,
            bboxRes.municipios,
            catalogo,
          );
          if (encontrado) {
            guardarCoordsUsuario(lat, lng);
            // Dispatch SET_PUNTO before setParams so CHANGE_MUNICIPIO preserves non-manual GPS pin
            dispatch({
              type: "SET_PUNTO",
              punto: { lat, lng, manual: false, fitTs: Date.now() },
            });
            if (encontrado.estado !== estadoSel || encontrado.municipio !== munSel) {
              setParams({ estado: encontrado.estado, municipio: encontrado.municipio });
            }
            setAvisoGps({
              kind: "detected",
              municipio: encontrado.municipio,
              estado: encontrado.estado,
              ts: Date.now(),
            });
          } else {
            // Outside Mexico (> 50 km from nearest municipality): keep current municipality untouched
            setAvisoGps({ kind: "out_of_mexico", ts: Date.now() });
          }
        } catch {
          setAvisoGps({ kind: "bbox_error", ts: Date.now() });
        } finally {
          setDetectandoGps(false);
        }
      },
      () => {
        setDetectandoGps(false);
        setAvisoGps({ kind: "denied", ts: Date.now() });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }, [catalogo, dispatch, estadoSel, munSel, setParams]);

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
          etiqueta: t.cheapestInRadius(st.radioKm),
          etiquetaEs: t.isCheapestInRadius(st.radioKm),
        };
      }
    }

    return {
      estacion: ordenadas[0],
      etiqueta: t.cheapestInMunicipality,
      etiquetaEs: t.isCheapestInMunicipality,
    };
  }, [estacionesConPrecio, st.fuel, st.punto, st.radioKm, t]);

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

  // Price-ranked (#1..#4) comparison items + honest unavailable-fuel items on fuel switch
  const { comparadasConPrecio, comparadasSinPrecio, rankComparadaPorNumero } =
    useMemo(() => {
      const conPrecio: EstacionComparada[] = [];
      const sinPrecio: EstacionSinCombustible[] = [];

      for (const num of st.comparadas) {
        const est = todasEstaciones.find((e) => e.numero === num);
        if (!est) continue;
        const d =
          st.punto && est.latitud != null && est.longitud != null
            ? distKm(st.punto.lat, st.punto.lng, est.latitud, est.longitud)
            : null;
        const val = est[st.fuel];
        if (val != null && !Number.isNaN(val)) {
          conPrecio.push({ estacion: est, precio: val, distKm: d });
        } else {
          sinPrecio.push({ estacion: est, distKm: d });
        }
      }

      conPrecio.sort(
        (a, b) => a.precio - b.precio || (a.distKm ?? 999) - (b.distKm ?? 999),
      );

      const rankMap: Record<string, number> = {};
      conPrecio.forEach((item, idx) => {
        rankMap[item.estacion.numero] = idx + 1;
      });

      return {
        comparadasConPrecio: conPrecio,
        comparadasSinPrecio: sinPrecio,
        rankComparadaPorNumero: rankMap,
      };
    }, [st.comparadas, todasEstaciones, st.fuel, st.punto]);

  const totalComparadas =
    comparadasConPrecio.length + comparadasSinPrecio.length;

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

  // Homogenized active station for PriceSpectrum: syncs across Map clicks, ComparisonPanel, and FuelCalculator previews
  const numeroActivoEspectro =
    st.previewMapa?.numero ??
    st.seleccionadoNumero ??
    (!st.etiquetasColapsadas ? (refMasBarata?.estacion.numero ?? null) : null);

  const estacionEspectro = useMemo(
    () =>
      numeroActivoEspectro
        ? (estacionesConPrecio.find((e) => e.numero === numeroActivoEspectro) ?? null)
        : null,
    [numeroActivoEspectro, estacionesConPrecio],
  );

  const precioEspectro =
    estacionEspectro && estacionEspectro[st.fuel] != null
      ? (estacionEspectro[st.fuel] as number)
      : null;

  const categoriaEspectro: Categoria | null =
    precioEspectro != null ? categorizar(precioEspectro, preciosFuel) : null;

  const distanciaSeleccion =
    st.punto && seleccionada?.latitud != null && seleccionada?.longitud != null
      ? distKm(st.punto.lat, st.punto.lng, seleccionada.latitud, seleccionada.longitud)
      : null;

  // Inverted calculator data: Focused station (or initial cheapest in radius) on top, Cheapest below
  const calcData = useMemo(() => {
    if (!refMasBarata) return null;
    const barata = refMasBarata.estacion;
    const foco = seleccionada ?? barata;
    const esMismaEstacion = foco.numero === barata.numero;
    const viendoBarataPreview =
      seleccionada != null &&
      !esMismaEstacion &&
      st.previewMapa?.numero === barata.numero;
    const focoDistanciaKm =
      st.punto && foco.latitud != null && foco.longitud != null
        ? distKm(st.punto.lat, st.punto.lng, foco.latitud, foco.longitud)
        : null;

    return {
      focoNumero: foco.numero,
      focoNombre: formatearNombreEstacion(foco.nombre, foco.numero),
      focoPrecio: foco[st.fuel] as number,
      focoDistanciaKm,
      esMismaEstacion,
      tieneSeleccionManual: seleccionada != null,
      vistaActivaMapa: (viendoBarataPreview ? "barata" : "seleccionada") as
        | "seleccionada"
        | "barata",
      barataNumero: barata.numero,
      barataNombre: formatearNombreEstacion(barata.nombre, barata.numero),
      barataPrecio: barata[st.fuel] as number,
      etiquetaBarata: refMasBarata.etiqueta,
      etiquetaEsBarata: refMasBarata.etiquetaEs,
    };
  }, [refMasBarata, seleccionada, st.fuel, st.previewMapa, st.punto]);

  const etiquetaTanqueMovil = useMemo(() => {
    if (!calcData) return null;
    const m = st.calc.monto > 0 ? st.calc.monto : st.calc.tipo === "litros" ? 40 : 500;
    if (st.calc.tipo === "litros") {
      const costoRedondeado = Math.round(m * calcData.focoPrecio);
      return `${t.tankShort} ${m} L · $${costoRedondeado.toLocaleString("es-MX")}`;
    }
    const litros = (m / calcData.focoPrecio).toFixed(1);
    return `${t.tankShort} $${m} · ${litros} L`;
  }, [st.calc, calcData, t]);

  const onSelectEstacion = useCallback(
    (numero: string) => {
      setSheetCalcMovil(false);
      dispatch({ type: "SELECT", numero, esMovil: esVistaMovil() });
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
    dispatch({
      type: "SELECT",
      numero: refMasBarata.estacion.numero,
      esMovil: esVistaMovil(),
    });
  }, [refMasBarata, dispatch]);

  const previsualizarSeleccionadaCalc = useCallback(() => {
    if (!calcData) return;
    setSheetCalcMovil(false);
    dispatch({ type: "PREVIEW_MAPA", numero: calcData.focoNumero });
  }, [calcData, dispatch]);

  const previsualizarBarataCalc = useCallback(() => {
    if (!calcData) return;
    setSheetCalcMovil(false);
    dispatch({ type: "PREVIEW_MAPA", numero: calcData.barataNumero });
  }, [calcData, dispatch]);

  const sinUbicacion = !estadoSel || !munSel;
  const noEncontrado =
    (query.error instanceof ApiError &&
      (query.error.status === 404 || query.error.status === 400)) ||
    (!!query.data && disponibles.size === 0);

  const mostrarPanelComparar =
    st.panelCompararAbierto && totalComparadas > 0;

  const textoAvisoGps = useMemo(() => {
    if (!avisoGps) return null;
    switch (avisoGps.kind) {
      case "detected":
        return t.locDetected(
          capitalizar(avisoGps.municipio),
          capitalizar(avisoGps.estado),
        );
      case "out_of_mexico":
        return sinUbicacion ? t.locOutsideMxWelcome : t.locOutsideMxKeep;
      case "bbox_error":
        return t.locBboxError;
      case "denied":
        return t.locDenied;
      case "unsupported":
        return t.locUnsupported;
    }
  }, [avisoGps, sinUbicacion, t]);

  const nodoAvisoGps =
    textoAvisoGps && avisoGps ? (
      <p
        key={avisoGps.ts}
        role="status"
        aria-live="polite"
        className={[
          "glass-subtle inline-flex max-w-[11.5rem] items-center rounded-full border border-sand-300/55 px-3 py-1.5 text-[11px] font-medium leading-4 text-ink-900/90 shadow-xs sm:max-w-xs sm:px-3.5",
          avisoGps.kind === "detected"
            ? "gas-toast-subtle"
            : "gas-toast-subtle--long",
        ].join(" ")}
      >
        <span className="truncate">{textoAvisoGps}</span>
      </p>
    ) : null;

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

      {sinUbicacion ? (
        <div className="mx-auto max-w-2xl py-8 sm:py-16">
          <div className="rounded-3xl border border-sand-200 bg-surface p-6 text-center shadow-[var(--shadow-card)] sm:p-10">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:text-brand-200">
              {t.heroBadge}
            </span>
            <h1 className="mt-4 text-balance text-3xl font-semibold text-ink-900 sm:text-4xl">
              {t.heroTitle}
            </h1>
            <p className="mx-auto mt-2.5 max-w-md text-pretty text-sm text-ink-700 sm:text-base">
              {t.heroBody}
            </p>

            <div className="mt-6 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={detectarMunicipioPorGps}
                disabled={detectandoGps}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-50"
              >
                <IconPin className="size-4" />
                {detectandoGps ? t.detectingMunicipality : t.useMyLocation}
              </button>

              <button
                type="button"
                onClick={() => setModalUbicacion(true)}
                disabled={cargandoCatalogo}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-sand-300 bg-sand-50 px-6 py-3 text-sm font-semibold text-ink-900 transition-colors hover:bg-sand-100"
              >
                <IconSearch className="size-4 text-ink-500" />
                {cargandoCatalogo ? t.loadingCatalog : t.searchLocation}
              </button>
            </div>

            {nodoAvisoGps && (
              <div className="mt-4 flex justify-center">{nodoAvisoGps}</div>
            )}

            {recientes.length > 0 && (
              <div className="mt-6 border-t border-sand-200 pt-5">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                  {t.recentLocations}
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
          {/* Breathing Top Control Bar (strictly 2 controls on mobile: Municipality + FuelDropdown) */}
          <div className="relative z-20 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setModalUbicacion(true)}
              className="group inline-flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-sand-300 bg-surface px-3 py-1.5 text-left shadow-xs transition-colors hover:border-brand-600/50 hover:bg-sand-50 sm:flex-initial"
            >
              <IconPin className="size-4 shrink-0 text-brand-600 dark:text-brand-300" />
              <span className="truncate text-sm font-semibold text-ink-900 sm:text-base">
                {capitalizar(munSel)}, {capitalizar(estadoSel)}
              </span>
              <IconChevronDown className="ml-auto size-4 shrink-0 text-ink-500 transition-transform group-hover:translate-y-0.5 sm:ml-0" />
              <kbd className="hidden rounded border border-sand-200 bg-sand-50 px-1.5 py-0.5 font-sans text-[10px] font-medium text-ink-500 lg:inline-block">
                /
              </kbd>
            </button>

            <div className="flex shrink-0 items-center gap-2">
              {query.data && (
                <div className="hidden lg:block">
                  <FreshnessBadge
                    fuente={query.data.fuente}
                    fecha={query.data.fecha_datos}
                  />
                </div>
              )}

              {query.data && disponibles.size > 0 && (
                <FuelDropdown
                  fuel={st.fuel}
                  disponibles={disponibles}
                  minPorFuel={minPorFuel}
                  onChange={(fuel) => dispatch({ type: "SET_FUEL", fuel })}
                />
              )}
            </div>
          </div>

          {query.isLoading ? (
            <div className="grid gap-3.5 lg:grid-cols-12">
              <div className="relative lg:col-span-8 xl:col-span-9">
                <Skeleton className="h-[calc(100dvh-7.5rem)] min-h-[460px] w-full" />
                {nodoAvisoGps && (
                  <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-30 flex justify-center sm:inset-x-3 sm:top-3">
                    {nodoAvisoGps}
                  </div>
                )}
              </div>
              <div className="hidden space-y-3 lg:col-span-4 lg:block xl:col-span-3">
                <Skeleton className="h-80 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            </div>
          ) : noEncontrado ? (
            <ComingSoonState
              titulo={t.noStationsTitle}
              detalle={t.noStationsDetail(capitalizar(munSel), capitalizar(estadoSel))}
              accion={
                <button
                  type="button"
                  onClick={() => setModalUbicacion(true)}
                  className="rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  {t.chooseOtherMunicipality}
                </button>
              }
            />
          ) : query.isError ? (
            <ErrorState
              titulo={t.errorTitle}
              detalle={t.errorDetail}
              accion={
                <button
                  type="button"
                  onClick={() => query.refetch()}
                  className="rounded-full bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  {t.retry}
                </button>
              }
            />
          ) : (
            query.data && (
              /* RADICALLY SIMPLIFIED 2-ZONE WORKSPACE:
                 - Mobile: 100% Full-Viewport Map + On-Demand Floating Card / Sheets
                 - Desktop: Protagonist Map (8-9 cols) + Fixed Right Calculator & Comparison Panel (4-3 cols) */
              <div className="grid gap-3.5 lg:grid-cols-12 lg:items-start">
                {/* ZONE 1: PROTAGONIST MAP CANVAS (isolated at z-10 so modals at z-[1000] always stay on top) */}
                <div className="min-w-0 lg:col-span-8 xl:col-span-9">
                  <div className="relative isolate z-10 h-[calc(100dvh-7.5rem)] min-h-[460px] w-full lg:h-[calc(100dvh-7.25rem)] lg:min-h-[560px]">
                    <LazyStationMap
                      municipioKey={`${estadoSel}:${munSel}`}
                      estaciones={marcadores}
                      seleccionadoNumero={st.seleccionadoNumero}
                      previewMapa={st.previewMapa}
                      rankComparadaPorNumero={rankComparadaPorNumero}
                      etiquetasColapsadas={st.etiquetasColapsadas}
                      radioKm={st.radioKm}
                      punto={st.punto}
                      modoFijar={st.modoFijar}
                      bottomPadding={
                        esVistaMovil() &&
                        (seleccionada || mostrarPanelComparar || sheetCalcMovil)
                          ? 195
                          : 36
                      }
                      onSelect={onSelectEstacion}
                      onEmptyMapClick={onEmptyMapClick}
                      onFijarPunto={onFijarPunto}
                    />

                    {/* Zero-Scroll Floating On-Map Controls */}
                    <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-[400] sm:inset-x-3 sm:top-3">
                      <MapToolbar
                        radioKm={st.radioKm}
                        modoFijar={st.modoFijar}
                        tienePunto={!!st.punto}
                        detectandoUbicacion={detectandoGps}
                        etiquetaTanqueMovil={etiquetaTanqueMovil}
                        calcMovilAbierta={sheetCalcMovil}
                        onRadioChange={(radioKm) =>
                          dispatch({ type: "SET_RADIO", radioKm })
                        }
                        onToggleFijar={() =>
                          dispatch({ type: "TOGGLE_MODO_FIJAR" })
                        }
                        onUbicarme={detectarMunicipioPorGps}
                        onQuitarPunto={() => dispatch({ type: "CLEAR_PUNTO" })}
                        onEnfocarMasBarata={enfocarMasBarata}
                        onToggleCalcMovil={() =>
                          setSheetCalcMovil((v) => !v)
                        }
                      />
                    </div>

                    {/* Subtle Translucent Location Micro-Pill aligned with MapToolbar row */}
                    {nodoAvisoGps && (
                      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-[402] flex justify-center sm:inset-x-3 sm:top-3">
                        {nodoAvisoGps}
                      </div>
                    )}

                    {/* CHAINED COMPARISON FLOATING PROMPT (1/4 -> 2/4, or + Agregar otra for 3/4..4/4) */}
                    {st.comparandoEncadenado && !sheetCalcMovil && (
                      <div className="pb-safe absolute inset-x-2.5 bottom-2.5 z-[415] lg:inset-x-auto lg:bottom-4 lg:left-4 lg:max-w-md lg:pb-0">
                        <div className="glass flex items-center justify-between gap-2.5 rounded-2xl border border-brand-600/50 px-3.5 py-2.5 shadow-xl">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="tabular shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">
                              {totalComparadas}/{MAX_COMPARADAS}
                            </span>
                            <p className="text-xs font-semibold text-ink-900">
                              {t.comparePrompt}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {totalComparadas >= 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  dispatch({
                                    type: "SET_PANEL_COMPARAR",
                                    abierto: true,
                                  })
                                }
                                className="tabular rounded-full bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
                              >
                                {t.viewCount(totalComparadas)}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                dispatch({ type: "CANCELAR_ENCADENADO" })
                              }
                              className="rounded-full border border-sand-300 bg-surface px-2.5 py-1 text-xs font-semibold text-ink-700 hover:bg-sand-100"
                            >
                              {t.cancel}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* SINGLE FLOATING STATION CARD + MOBILE DOCKED MINIMIZED COMPARISON BAR */}
                    {seleccionada &&
                      seleccionadaCat &&
                      !sheetCalcMovil &&
                      !st.comparandoEncadenado && (
                        <div
                          className={[
                            "pb-safe absolute inset-x-2.5 bottom-2.5 z-[405] lg:inset-x-auto lg:bottom-4 lg:left-4 lg:w-[375px] lg:pb-0",
                            mostrarPanelComparar ? "hidden lg:block" : "block",
                          ].join(" ")}
                        >
                          <StationDetail
                            estacion={seleccionada}
                            categoria={seleccionadaCat}
                            fuel={st.fuel}
                            distanciaKm={distanciaSeleccion}
                            radioKm={st.radioKm}
                            esMasBarataRef={
                              refMasBarata?.estacion.numero === seleccionada.numero
                            }
                            enComparativa={st.comparadas.includes(
                              seleccionada.numero,
                            )}
                            comparadasCount={totalComparadas}
                            maxComparadas={MAX_COMPARADAS}
                            onToggleComparar={() =>
                              dispatch({
                                type: "TOGGLE_COMPARAR",
                                numero: seleccionada.numero,
                              })
                            }
                            onClose={() => dispatch({ type: "DESELECT" })}
                          />

                          {/* Single Mobile Docked Trigger directly beneath StationDetail */}
                          {totalComparadas >= 1 && !mostrarPanelComparar && (
                            <button
                              type="button"
                              onClick={() =>
                                dispatch({
                                  type: "SET_PANEL_COMPARAR",
                                  abierto: true,
                                })
                              }
                              className="glass mt-1.5 flex w-full items-center justify-between rounded-2xl border border-brand-600/40 px-3.5 py-2 text-xs font-semibold text-ink-900 shadow-lg transition-colors hover:bg-surface lg:hidden"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <IconCompare className="size-3.5 text-brand-600 dark:text-brand-300" />
                                <span className="tabular">
                                  {t.compareListTrigger(totalComparadas)}
                                </span>
                              </span>
                              <span className="text-brand-700 dark:text-brand-300" aria-hidden="true">
                                ▲
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                    {/* SINGLE MOBILE STANDALONE DOCKED TRIGGER (when StationDetail & panels are closed) */}
                    {!seleccionada &&
                      !mostrarPanelComparar &&
                      !st.comparandoEncadenado &&
                      !sheetCalcMovil &&
                      totalComparadas >= 1 && (
                        <div className="pb-safe absolute inset-x-2.5 bottom-2.5 z-[405] lg:hidden">
                          <button
                            type="button"
                            onClick={() =>
                              dispatch({
                                type: "SET_PANEL_COMPARAR",
                                abierto: true,
                              })
                            }
                            className="glass flex w-full items-center justify-between rounded-2xl border border-brand-600/40 px-3.5 py-2.5 text-xs font-semibold text-ink-900 shadow-lg transition-colors hover:bg-surface"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <IconCompare className="size-3.5 text-brand-600 dark:text-brand-300" />
                              <span className="tabular">
                                {t.compareListTrigger(totalComparadas)}
                              </span>
                            </span>
                            <span className="text-brand-700 dark:text-brand-300" aria-hidden="true">
                              ▲
                            </span>
                          </button>
                        </div>
                      )}

                    {/* MOBILE ON-DEMAND COMPARISON BOTTOM SHEET */}
                    {mostrarPanelComparar && !sheetCalcMovil && (
                      <div className="pb-safe absolute inset-x-2.5 bottom-2.5 z-[410] lg:hidden">
                        <ComparisonPanel
                          items={comparadasConPrecio}
                          itemsSinPrecio={comparadasSinPrecio}
                          seleccionadoNumero={st.seleccionadoNumero}
                          puedeAgregarOtra={totalComparadas < MAX_COMPARADAS}
                          radioKm={st.radioKm}
                          fuel={st.fuel}
                          calcTipo={st.calc.tipo}
                          calcMonto={st.calc.monto}
                          variant="sheet"
                          onAgregarOtra={() =>
                            dispatch({
                              type: "ARMAR_AGREGAR_OTRA",
                              esMovil: true,
                            })
                          }
                          onRemove={(num) =>
                            dispatch({ type: "TOGGLE_COMPARAR", numero: num })
                          }
                          onClear={() => dispatch({ type: "CLEAR_COMPARAR" })}
                          onClosePanel={() =>
                            dispatch({ type: "SET_PANEL_COMPARAR", abierto: false })
                          }
                          onFocusStation={(num) =>
                            dispatch({
                              type: "FOCUS_DESDE_COMPARATIVA",
                              numero: num,
                              esMovil: true,
                            })
                          }
                        />
                      </div>
                    )}

                    {/* MOBILE ON-DEMAND TANK CALCULATOR BOTTOM SHEET */}
                    {sheetCalcMovil && calcData && (
                      <div className="pb-safe absolute inset-x-2.5 bottom-2.5 z-[420] max-h-[82%] space-y-2 overflow-y-auto overscroll-contain rounded-2xl lg:hidden">
                        <FuelCalculator
                          tipo={st.calc.tipo}
                          monto={st.calc.monto}
                          onTipo={(tp) => dispatch({ type: "SET_CALC_TIPO", tipo: tp })}
                          onMonto={(n) =>
                            dispatch({ type: "SET_CALC_MONTO", monto: n })
                          }
                          focoNombre={calcData.focoNombre}
                          focoPrecio={calcData.focoPrecio}
                          focoDistanciaKm={calcData.focoDistanciaKm}
                          radioKm={st.radioKm}
                          esMismaEstacion={calcData.esMismaEstacion}
                          tieneSeleccionManual={calcData.tieneSeleccionManual}
                          vistaActivaMapa={calcData.vistaActivaMapa}
                          onEnfocarSeleccionada={previsualizarSeleccionadaCalc}
                          barataNombre={calcData.barataNombre}
                          barataPrecio={calcData.barataPrecio}
                          etiquetaBarata={calcData.etiquetaBarata}
                          etiquetaEsBarata={calcData.etiquetaEsBarata}
                          onEnfocarBarata={previsualizarBarataCalc}
                          onClose={() => setSheetCalcMovil(false)}
                        />

                        {kpis && (
                          <div className="rounded-[var(--radius-card)] border border-sand-200 bg-surface shadow-md">
                            <button
                              type="button"
                              onClick={() => setEspectroAbierto((v) => !v)}
                              aria-expanded={espectroAbierto}
                              className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-ink-700"
                            >
                              <span className="tabular truncate">
                                {t.municipalRange(
                                  formatearPesos(kpis.min),
                                  formatearPesos(kpis.max),
                                  kpis.count,
                                )}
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
                                  precioSeleccionado={precioEspectro}
                                  categoriaSeleccionada={categoriaEspectro}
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
                    Auto-open ComparisonPanel (or single Lista comparativa trigger) + FuelCalculator + PriceSpectrum */}
                <div className="hidden min-w-0 space-y-3 lg:sticky lg:top-15 lg:col-span-4 lg:block lg:max-h-[calc(100dvh-7.25rem)] lg:overflow-y-auto xl:col-span-3">
                  {mostrarPanelComparar ? (
                    <ComparisonPanel
                      items={comparadasConPrecio}
                      itemsSinPrecio={comparadasSinPrecio}
                      seleccionadoNumero={st.seleccionadoNumero}
                      puedeAgregarOtra={totalComparadas < MAX_COMPARADAS}
                      radioKm={st.radioKm}
                      fuel={st.fuel}
                      calcTipo={st.calc.tipo}
                      calcMonto={st.calc.monto}
                      variant="panel"
                      onAgregarOtra={() =>
                        dispatch({
                          type: "ARMAR_AGREGAR_OTRA",
                          esMovil: false,
                        })
                      }
                      onRemove={(num) =>
                        dispatch({ type: "TOGGLE_COMPARAR", numero: num })
                      }
                      onClear={() => dispatch({ type: "CLEAR_COMPARAR" })}
                      onClosePanel={() =>
                        dispatch({ type: "SET_PANEL_COMPARAR", abierto: false })
                      }
                      onFocusStation={(num) =>
                        dispatch({
                          type: "FOCUS_DESDE_COMPARATIVA",
                          numero: num,
                          esMovil: false,
                        })
                      }
                    />
                  ) : (
                    totalComparadas >= 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          dispatch({
                            type: "SET_PANEL_COMPARAR",
                            abierto: true,
                          })
                        }
                        className="flex w-full items-center justify-between rounded-[var(--radius-card)] border border-brand-600/35 bg-surface px-4 py-3 text-xs font-semibold text-ink-900 shadow-xs transition-colors hover:bg-sand-50"
                      >
                        <span className="inline-flex items-center gap-2">
                          <IconCompare className="size-4 text-brand-600 dark:text-brand-300" />
                          <span className="tabular">
                            {t.compareListTrigger(totalComparadas)}
                          </span>
                        </span>
                        <span className="text-brand-700 dark:text-brand-300" aria-hidden="true">
                          ▲
                        </span>
                      </button>
                    )
                  )}

                  {calcData && (
                    <FuelCalculator
                      tipo={st.calc.tipo}
                      monto={st.calc.monto}
                      onTipo={(tp) => dispatch({ type: "SET_CALC_TIPO", tipo: tp })}
                      onMonto={(n) => dispatch({ type: "SET_CALC_MONTO", monto: n })}
                      focoNombre={calcData.focoNombre}
                      focoPrecio={calcData.focoPrecio}
                      focoDistanciaKm={calcData.focoDistanciaKm}
                      radioKm={st.radioKm}
                      esMismaEstacion={calcData.esMismaEstacion}
                      tieneSeleccionManual={calcData.tieneSeleccionManual}
                      vistaActivaMapa={calcData.vistaActivaMapa}
                      onEnfocarSeleccionada={previsualizarSeleccionadaCalc}
                      barataNombre={calcData.barataNombre}
                      barataPrecio={calcData.barataPrecio}
                      etiquetaBarata={calcData.etiquetaBarata}
                      etiquetaEsBarata={calcData.etiquetaEsBarata}
                      onEnfocarBarata={previsualizarBarataCalc}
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
                          {t.municipalRange(
                            formatearPesos(kpis.min),
                            formatearPesos(kpis.max),
                            kpis.count,
                          )}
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
                            precioSeleccionado={precioEspectro}
                            categoriaSeleccionada={categoriaEspectro}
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
