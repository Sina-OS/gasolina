import type { FunctionComponent } from "preact";
import { useCallback, useEffect, useMemo, useState } from "preact/hooks";

import { FreshnessBadge } from "@/components/data/FreshnessBadge";
import {
  IconCalculator,
  IconChevronDown,
  IconCompare,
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

import {
  ComparisonPanel,
  type EstacionComparada,
} from "@/features/gasolina/ComparisonPanel";
import { FuelCalculator } from "@/features/gasolina/FuelCalculator";
import { LocationPickerModal } from "@/features/gasolina/LocationPickerModal";
import { MapToolbar } from "@/features/gasolina/MapToolbar";
import { MobileStationSheet } from "@/features/gasolina/MobileStationSheet";
import { PriceSpectrum } from "@/features/gasolina/PriceSpectrum";
import { StationDetail } from "@/features/gasolina/StationDetail";
import {
  StationListPanel,
  type ItemEstacionLista,
} from "@/features/gasolina/StationListPanel";
import type { MarcadorEstacion } from "@/features/gasolina/StationMap";
import { useGasolinaState, type PuntoUsuario } from "@/features/gasolina/useGasolinaState";

interface StationMapProps {
  estaciones: MarcadorEstacion[];
  seleccionadoNumero: string | null;
  comparadasNumeros?: string[];
  hoveredNumero?: string | null;
  filtroCategoria: Categoria | null;
  modoCerca?: boolean;
  radioKm?: number;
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
  const [hoveredNumero, setHoveredNumero] = useState<string | null>(null);
  const [recientes, setRecientes] = useState<UbicacionReciente[]>(() => leerRecientes());
  const [detectandoGps, setDetectandoGps] = useState(false);
  const [avisoGpsMun, setAvisoGpsMun] = useState<string | null>(null);

  useEffect(() => {
    dispatch({ type: "CHANGE_MUNICIPIO" });
    setHoveredNumero(null);
    if (estadoSel && munSel) {
      setRecientes(guardarReciente(estadoSel, munSel));
    }
  }, [estadoSel, munSel, dispatch]);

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
        dispatch({
          type: "SET_PUNTO",
          punto: { lat, lng, manual: false, zoomTs: Date.now() },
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

  const rankPorNumero = useMemo(() => {
    const ordenadas = [...estacionesConPrecio].sort(
      (a, b) => (a[st.fuel] as number) - (b[st.fuel] as number),
    );
    const r = new Map<string, number>();
    ordenadas.forEach((e, idx) => r.set(e.numero, idx + 1));
    return r;
  }, [estacionesConPrecio, st.fuel]);

  // Unified station list: in "cerca" mode, primary group (<= radioKm) comes first sorted by smart price+distance,
  // followed by secondary out-of-radius stations (> radioKm) sorted by distance/price.
  const listaOrdenada: ItemEstacionLista[] = useMemo(() => {
    const enriquecidas: ItemEstacionLista[] = estacionesConPrecio.map((e) => {
      const precio = e[st.fuel] as number;
      const d =
        st.punto && e.latitud != null && e.longitud != null
          ? distKm(st.punto.lat, st.punto.lng, e.latitud, e.longitud)
          : null;
      const dentro = d != null && d <= st.radioKm;
      return {
        numero: e.numero,
        nombre: e.nombre || e.numero,
        direccion: e.direccion || "",
        precio,
        categoria: categorizar(precio, preciosFuel),
        distKm: d,
        dentroRadio: dentro,
        lat: e.latitud,
        lng: e.longitud,
      };
    });

    if (st.orden === "cerca" && st.punto) {
      const enRadio = enriquecidas
        .filter((x) => x.dentroRadio)
        .sort((a, b) => {
          const sa = a.precio + (a.distKm ?? 0) * 0.15;
          const sb = b.precio + (b.distKm ?? 0) * 0.15;
          return sa - sb;
        });
      const fueraRadio = enriquecidas
        .filter((x) => !x.dentroRadio)
        .sort((a, b) => (a.distKm ?? 9999) - (b.distKm ?? 9999));
      return [...enRadio, ...fueraRadio];
    }

    return enriquecidas.sort((a, b) => a.precio - b.precio);
  }, [estacionesConPrecio, st.fuel, st.punto, st.radioKm, st.orden, preciosFuel]);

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
          };
        }),
    [estacionesConPrecio, st.fuel, preciosFuel, rankPorNumero, st.punto, st.radioKm],
  );

  // Manual multi-station comparison items (resolved against current fuel)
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

  const tieneComparativaActiva = comparadasItems.length >= 2;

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
    if (carruselMapa.length === 0 || !st.seleccionadoNumero) return 0;
    const idx = carruselMapa.findIndex((x) => x.numero === st.seleccionadoNumero);
    return idx >= 0 ? idx : 0;
  }, [carruselMapa, st.seleccionadoNumero]);

  const buscarEstacion = useCallback(
    (numero: string | null): EstacionGasolina | null =>
      numero ? (todasEstaciones.find((e) => e.numero === numero) ?? null) : null,
    [todasEstaciones],
  );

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
      dispatch({
        type: "SET_PUNTO",
        punto: { lat, lng, manual: true, zoomTs: Date.now() },
      }),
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
    st.orden === "cerca" && st.punto
      ? `cerca (≤${st.radioKm} km)`
      : "más baratas";

  const distMovil =
    st.punto &&
    estacionSheetMovil?.latitud != null &&
    estacionSheetMovil?.longitud != null
      ? distKm(
          st.punto.lat,
          st.punto.lng,
          estacionSheetMovil.latitud,
          estacionSheetMovil.longitud,
        )
      : null;

  return (
    <div className="mx-auto w-full max-w-[1520px] px-3 py-3 sm:px-5 sm:py-3.5">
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
        <div className="space-y-3">
          {/* Top Unified Control Strip */}
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setModalUbicacion(true)}
                className="group inline-flex min-w-0 items-center gap-2 rounded-2xl border border-sand-300 bg-surface px-3.5 py-1.5 text-left shadow-xs transition-colors hover:border-brand-600/50 hover:bg-sand-50"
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

            {query.data && disponibles.size > 0 && (
              <div className="flex items-center justify-between gap-2">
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
                              "tabular hidden text-[11px] sm:inline",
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
              </div>
            )}
          </div>

          {query.isLoading ? (
            <div className="grid gap-3.5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-4 xl:col-span-3">
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-80 w-full" />
              </div>
              <div className="lg:col-span-5 xl:col-span-6">
                <Skeleton className="h-[460px] w-full lg:h-[calc(100dvh-7.75rem)]" />
              </div>
              <div className="hidden space-y-3 lg:col-span-3 lg:block">
                <Skeleton className="h-72 w-full" />
                <Skeleton className="h-44 w-full" />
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
                {/* MOBILE VIEW SWITCHER (`< lg`): Mapa | Ranking | Ahorro / Comparar */}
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
                    Lista ({estacionesConPrecio.length})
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
                    {tieneComparativaActiva ? (
                      <>
                        <IconCompare className="size-4" />
                        Comparar ({comparadasItems.length})
                      </>
                    ) : (
                      <>
                        <IconCalculator className="size-4" />
                        Ahorro
                      </>
                    )}
                  </button>
                </div>

                {/* 3-COLUMN ABOVE-THE-FOLD DESKTOP WORKSPACE + ADAPTIVE MOBILE VIEWS */}
                <div className="grid gap-3.5 lg:grid-cols-12 lg:items-start">
                  {/* COLUMN 1 (LEFT ON DESKTOP): Price Spectrum + Internally Scrollable Station List */}
                  <div
                    className={[
                      "min-w-0 space-y-3 lg:col-span-4 xl:col-span-3",
                      vistaMovil === "lista" ? "block" : "hidden lg:block",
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

                    {kpis && (
                      <StationListPanel
                        items={listaOrdenada}
                        orden={st.orden}
                        radioKm={st.radioKm}
                        tienePunto={!!st.punto}
                        seleccionadoId={st.seleccionadoNumero}
                        comparadasIds={st.comparadas}
                        precioMax={kpis.max}
                        precioProm={kpis.prom}
                        litrosTanque={litrosRef}
                        mostrarBotonMapa={vistaMovil === "lista"}
                        onAmpliarRadio={() =>
                          dispatch({ type: "SET_RADIO", radioKm: 5 })
                        }
                        onSelect={onSelectEstacion}
                        onToggleComparar={(num) =>
                          dispatch({ type: "TOGGLE_COMPARAR", numero: num })
                        }
                        onHover={setHoveredNumero}
                      />
                    )}
                  </div>

                  {/* COLUMN 2 (CENTER ON DESKTOP): Interactive Map + Floating Overlay Controls */}
                  <div
                    className={[
                      "min-w-0 lg:sticky lg:top-15 lg:col-span-5 xl:col-span-6",
                      vistaMovil !== "mapa" ? "hidden lg:block" : "block",
                    ].join(" ")}
                  >
                    <div className="relative h-[calc(100dvh-13rem)] min-h-[420px] w-full lg:h-[calc(100dvh-7.75rem)] lg:min-h-[540px]">
                      <LazyStationMap
                        estaciones={marcadores}
                        seleccionadoNumero={st.seleccionadoNumero}
                        comparadasNumeros={st.comparadas}
                        hoveredNumero={hoveredNumero}
                        filtroCategoria={st.filtroCategoria}
                        modoCerca={st.orden === "cerca"}
                        radioKm={st.radioKm}
                        punto={st.punto}
                        modoFijar={st.modoFijar}
                        bottomPadding={
                          typeof window !== "undefined" &&
                          window.innerWidth < 1024 &&
                          (tieneComparativaActiva || estacionSheetMovil)
                            ? 210
                            : 32
                        }
                        onSelect={(num) => onSelectEstacion(num, false)}
                        onDeselect={onDeselectEstacion}
                        onFijarPunto={onFijarPunto}
                      />

                      {/* Floating Overlay Controls Directly on the Map (Ranking/Proximity + Mi GPS + Compare) */}
                      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-[400] sm:inset-x-3 sm:top-3">
                        <MapToolbar
                          orden={st.orden}
                          radioKm={st.radioKm}
                          filtroCategoria={st.filtroCategoria}
                          modoFijar={st.modoFijar}
                          modoComparar={st.modoComparar}
                          comparadasCount={st.comparadas.length}
                          tienePunto={!!st.punto}
                          onOrdenChange={(orden) =>
                            dispatch({ type: "SET_ORDEN", orden })
                          }
                          onRadioChange={(radioKm) =>
                            dispatch({ type: "SET_RADIO", radioKm })
                          }
                          onToggleFiltro={(c) =>
                            dispatch({ type: "TOGGLE_FILTRO", categoria: c })
                          }
                          onToggleFijar={() =>
                            dispatch({ type: "TOGGLE_MODO_FIJAR" })
                          }
                          onToggleModoComparar={() =>
                            dispatch({ type: "TOGGLE_MODO_COMPARAR" })
                          }
                          onUbicarme={(lat, lng, manual, zoomTs) =>
                            dispatch({
                              type: "SET_PUNTO",
                              punto: { lat, lng, manual, zoomTs },
                            })
                          }
                          onQuitarPunto={() => dispatch({ type: "CLEAR_PUNTO" })}
                        />
                      </div>

                      {/* MOBILE BOTTOM OVERLAY: Dedicated Comparison Sheet (when 2+ selected) OR Carousel Sheet */}
                      <div className="pb-safe absolute inset-x-2.5 bottom-2 z-[400] lg:hidden">
                        {tieneComparativaActiva ? (
                          <ComparisonPanel
                            items={comparadasItems}
                            fuel={st.fuel}
                            calcTipo={st.calc.tipo}
                            calcMonto={st.calc.monto}
                            variant="sheet"
                            onRemove={(num) =>
                              dispatch({ type: "TOGGLE_COMPARAR", numero: num })
                            }
                            onClear={() => dispatch({ type: "CLEAR_COMPARAR" })}
                            onFocusStation={(num) =>
                              dispatch({ type: "SELECT", numero: num })
                            }
                          />
                        ) : (
                          estacionSheetMovil &&
                          estacionSheetMovil[st.fuel] != null && (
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
                              distanciaKm={distMovil}
                              dentroRadio={
                                st.orden === "cerca" && distMovil != null
                                  ? distMovil <= st.radioKm
                                  : null
                              }
                              precioMax={kpis?.max ?? null}
                              precioProm={kpis?.prom ?? null}
                              litrosTanque={litrosRef}
                              enComparativa={st.comparadas.includes(
                                estacionSheetMovil.numero,
                              )}
                              onToggleComparar={() =>
                                dispatch({
                                  type: "TOGGLE_COMPARAR",
                                  numero: estacionSheetMovil.numero,
                                })
                              }
                              onPrev={() => irACarrusel(-1)}
                              onNext={() => irACarrusel(1)}
                            />
                          )
                        )}
                      </div>
                    </div>

                    {estacionesConPrecio.length > marcadores.length && (
                      <p className="mt-1 text-right text-[11px] text-ink-500">
                        {marcadores.length} de {estacionesConPrecio.length} estaciones con pin en mapa · todas incluidas en el cálculo{" "}
                        {kpis ? `(prom. ${formatearPesos(kpis.prom)})` : ""}.
                      </p>
                    )}
                  </div>

                  {/* COLUMN 3 (RIGHT FIXED PANEL ON DESKTOP — ABOVE THE FOLD! + MOBILE 'AHORRO' TAB):
                      Calculator immediately visible on load + Comparison Panel (2+ stations) or Station Detail */}
                  <div
                    className={[
                      "min-w-0 space-y-3 lg:sticky lg:top-15 lg:col-span-3 xl:col-span-3 lg:max-h-[calc(100dvh-7.75rem)] lg:overflow-y-auto",
                      vistaMovil === "ahorro" ? "block" : "hidden lg:block",
                    ].join(" ")}
                  >
                    {/* Dedicated Manual Comparison Panel rises to top when 2+ stations are selected */}
                    {tieneComparativaActiva && (
                      <ComparisonPanel
                        items={comparadasItems}
                        fuel={st.fuel}
                        calcTipo={st.calc.tipo}
                        calcMonto={st.calc.monto}
                        variant="panel"
                        onRemove={(num) =>
                          dispatch({ type: "TOGGLE_COMPARAR", numero: num })
                        }
                        onClear={() => dispatch({ type: "CLEAR_COMPARAR" })}
                        onFocusStation={(num) =>
                          dispatch({ type: "SELECT", numero: num })
                        }
                      />
                    )}

                    {/* Fuel Calculator — visible from first impression on PC without scrolling */}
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

                    {/* Single-station detail card when < 2 stations are being compared */}
                    {!tieneComparativaActiva && (
                      <StationDetail
                        estacion={seleccionada}
                        categoria={seleccionadaCat}
                        fuel={st.fuel}
                        distanciaKm={distanciaSeleccion}
                        precioMax={kpis?.max ?? null}
                        precioProm={kpis?.prom ?? null}
                        litrosRef={litrosRef}
                        enComparativa={
                          !!seleccionada && st.comparadas.includes(seleccionada.numero)
                        }
                        onToggleComparar={() =>
                          seleccionada &&
                          dispatch({
                            type: "TOGGLE_COMPARAR",
                            numero: seleccionada.numero,
                          })
                        }
                        onClose={seleccionada ? onDeselectEstacion : undefined}
                      />
                    )}
                  </div>
                </div>

                {/* Floating Mobile Comparison Trigger Pill when on 'lista' view with 2+ selected */}
                {vistaMovil === "lista" && tieneComparativaActiva && (
                  <div className="pb-safe fixed inset-x-4 bottom-3 z-40 lg:hidden">
                    <button
                      type="button"
                      onClick={() => setVistaMovil("mapa")}
                      className="flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 py-3 text-sm font-bold text-white shadow-xl"
                    >
                      <IconCompare className="size-4" />
                      Ver comparativa de {comparadasItems.length} estaciones
                    </button>
                  </div>
                )}
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}
