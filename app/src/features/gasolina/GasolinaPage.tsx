import type { FunctionComponent } from "preact";
import { useCallback, useEffect, useMemo, useState } from "preact/hooks";

import { AutocompleteInput, type Opcion } from "@/components/data/AutocompleteInput";
import { KpiRow } from "@/components/data/KpiRow";
import { RankingTable, type FilaRanking } from "@/components/data/RankingTable";
import { FreshnessBadge } from "@/components/data/FreshnessBadge";
import {
  ComingSoonState,
  ErrorState,
  Skeleton,
  WelcomeState,
} from "@/components/ui/States";
import { useCatalogo } from "@/hooks/useCatalogo";
import { useJsonQuery } from "@/hooks/useJsonQuery";
import { useUbicacionSync } from "@/hooks/useUbicacion";
import { useUrlParams } from "@/hooks/useUrlParams";
import { ApiError } from "@/lib/api/client";
import { obtenerGasolina } from "@/lib/api/gasolina";
import { capitalizar, formatearPesos } from "@/lib/format";
import { distKm } from "@/lib/geo";
import { categorizar, type Categoria } from "@/lib/precios";
import type { EstacionGasolina, TipoCombustible } from "@/lib/types";

import { FuelPills } from "@/features/gasolina/FuelPills";
import { MapToolbar } from "@/features/gasolina/MapToolbar";
import { StationDetail } from "@/features/gasolina/StationDetail";
import { FuelCalculator } from "@/features/gasolina/FuelCalculator";
import { NearbyList, type Cercana } from "@/features/gasolina/NearbyList";
import { useGasolinaState, type PuntoUsuario } from "@/features/gasolina/useGasolinaState";
import type { MarcadorEstacion } from "@/features/gasolina/StationMap";

interface StationMapProps {
  estaciones: MarcadorEstacion[];
  seleccionadoNumero: string | null;
  filtroCategoria: Categoria | null;
  punto: PuntoUsuario | null;
  modoFijar: boolean;
  onSelect: (numero: string) => void;
  onDeselect: () => void;
  onFijarPunto: (lat: number, lng: number) => void;
}

/** Lazy-loads Leaflet only when a municipality with map markers is rendered. */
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

  // Clear station selection on municipality change while preserving fuel, calc & GPS pin
  useEffect(() => {
    dispatch({ type: "CHANGE_MUNICIPIO" });
  }, [estadoSel, munSel, dispatch]);

  const onSelectEstacion = useCallback(
    (n: string) => dispatch({ type: "SELECT", numero: n }),
    [dispatch],
  );
  const onDeselectEstacion = useCallback(() => dispatch({ type: "DESELECT" }), [dispatch]);
  const onFijarPunto = useCallback(
    (lat: number, lng: number) =>
      dispatch({ type: "SET_PUNTO", punto: { lat, lng, manual: true } }),
    [dispatch],
  );

  const query = useJsonQuery({
    key: `gasolina:${estadoSel}:${munSel}`,
    fetcher: (signal) => obtenerGasolina(estadoSel, munSel, signal),
    enabled: !!estadoSel && !!munSel,
    staleTime: 5 * 60_000,
  });

  const opcionesEstado: Opcion[] = useMemo(
    () =>
      Object.keys(catalogo ?? {})
        .sort()
        .map((e) => ({ value: e, label: e })),
    [catalogo],
  );
  const opcionesMunicipio: Opcion[] = useMemo(
    () => (catalogo?.[estadoSel] ?? []).map((m) => ({ value: m, label: m })),
    [catalogo, estadoSel],
  );

  // All stations reported by CNE (never drop unmapped stations from KPIs, Ranking, or Calculator)
  const todasEstaciones = useMemo(() => query.data?.datos ?? [], [query.data]);

  const disponibles = useMemo(() => {
    const s = new Set<TipoCombustible>();
    for (const f of FUELS) {
      if (todasEstaciones.some((e) => e[f] != null && !Number.isNaN(e[f]!))) {
        s.add(f);
      }
    }
    return s;
  }, [todasEstaciones]);

  // Auto-switch fuel if the newly chosen municipality doesn't sell the currently selected fuel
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

  // Map markers require valid coordinates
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
        })),
    [estacionesConPrecio, st.fuel, preciosFuel],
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

  const ranking: FilaRanking[] = useMemo(
    () =>
      [...estacionesConPrecio]
        .sort((a, b) => (a[st.fuel] as number) - (b[st.fuel] as number))
        .slice(0, 10)
        .map((e) => {
          const precio = e[st.fuel] as number;
          return {
            id: e.numero,
            nombre: e.nombre.length > 26 ? `${e.nombre.slice(0, 24)}…` : e.nombre,
            precio,
            categoria: categorizar(precio, preciosFuel),
          };
        }),
    [estacionesConPrecio, st.fuel, preciosFuel],
  );

  const buscarEstacion = (numero: string | null): EstacionGasolina | null =>
    numero ? (todasEstaciones.find((e) => e.numero === numero) ?? null) : null;

  const seleccionada = buscarEstacion(st.seleccionadoNumero);
  const seleccionadaCat: Categoria | null =
    seleccionada && seleccionada[st.fuel] != null
      ? categorizar(seleccionada[st.fuel] as number, preciosFuel)
      : null;

  // Savings Calculator: works across ALL stations with prices (even those lacking map coordinates)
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

  const cercanas: Cercana[] = useMemo(() => {
    if (!st.punto) return [];
    const lista = marcadores
      .map((m) => ({
        numero: m.numero,
        nombre: m.nombre,
        precio: m.precio,
        categoria: m.categoria,
        dist: distKm(st.punto!.lat, st.punto!.lng, m.lat, m.lng),
      }))
      .sort((a, b) => a.dist - b.dist);
    const dentro = lista.filter((x) => x.dist <= 2);
    return dentro.length >= 2 ? dentro.slice(0, 8) : lista.slice(0, 5);
  }, [marcadores, st.punto]);

  const cercanasDentro = cercanas.filter((c) => c.dist <= 2).length;
  const hayCercanas = !!st.punto && cercanas.length > 0;
  const distanciaSeleccion =
    st.punto && seleccionada?.latitud != null && seleccionada?.longitud != null
      ? distKm(st.punto.lat, st.punto.lng, seleccionada.latitud, seleccionada.longitud)
      : null;

  function elegirEstado(o: Opcion) {
    setParams({ estado: o.value });
  }
  function elegirMunicipio(o: Opcion) {
    setParams({ estado: estadoSel, municipio: o.value });
  }

  const sinUbicacion = !estadoSel || !munSel;
  const noEncontrado =
    (query.error instanceof ApiError &&
      (query.error.status === 404 || query.error.status === 400)) ||
    (!!query.data && disponibles.size === 0);

  const sinMapaCount = estacionesConPrecio.length - marcadores.length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="text-3xl md:text-4xl">Gasolina</h1>
      <p className="mt-1 text-ink-700">
        Elige tu estado y municipio para comparar precios oficiales por estación.
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 md:max-w-xl">
        <AutocompleteInput
          label="Estado"
          placeholder="Escribe tu estado"
          opciones={opcionesEstado}
          valorTexto={estadoSel ? capitalizar(estadoSel) : ""}
          onSelect={elegirEstado}
          onClear={() => setParams({})}
          cargando={cargandoCatalogo}
        />
        <AutocompleteInput
          label="Municipio"
          placeholder={estadoSel ? "Escribe tu municipio" : "Elige un estado primero"}
          opciones={opcionesMunicipio}
          valorTexto={munSel ? capitalizar(munSel) : ""}
          onSelect={elegirMunicipio}
          onClear={() => setParams({ estado: estadoSel })}
          disabled={!estadoSel}
          cargando={cargandoCatalogo}
        />
      </div>

      <div className="mt-8">
        {sinUbicacion ? (
          <WelcomeState
            titulo="Elige una ubicación"
            detalle="Selecciona tu estado y municipio para ver las gasolineras y sus precios en tiempo real."
          />
        ) : query.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-10 w-64" />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
            <Skeleton className="h-96" />
          </div>
        ) : noEncontrado ? (
          <ComingSoonState
            titulo="Aún no tenemos precios publicados aquí"
            detalle={`De momento la CNE no reporta precios vigentes para ${capitalizar(
              munSel,
            )}, ${capitalizar(estadoSel)}.`}
          />
        ) : query.isError ? (
          <ErrorState
            titulo="No se pudieron cargar los precios"
            detalle="Revisa tu conexión a internet o intenta de nuevo en unos segundos."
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
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <FuelPills
                  fuel={st.fuel}
                  disponibles={disponibles}
                  onChange={(f) => dispatch({ type: "SET_FUEL", fuel: f })}
                />
                <FreshnessBadge fuente={query.data.fuente} fecha={query.data.fecha_datos} />
              </div>

              <KpiRow
                items={[
                  { label: "Promedio", valor: kpis ? formatearPesos(kpis.prom) : "—" },
                  {
                    label: "Mínimo",
                    valor: kpis ? formatearPesos(kpis.min) : "—",
                    tono: "low",
                  },
                  {
                    label: "Máximo",
                    valor: kpis ? formatearPesos(kpis.max) : "—",
                    tono: "high",
                  },
                  { label: "Estaciones", valor: kpis ? String(kpis.count) : "0" },
                ]}
              />

              <div className="grid gap-5 lg:grid-cols-12">
                <div
                  className={[
                    "order-2 grid content-start gap-5 lg:order-1 lg:col-span-5 lg:grid-cols-1 xl:col-span-3",
                    hayCercanas ? "md:grid-cols-2" : "",
                  ].join(" ")}
                >
                  <RankingTable
                    titulo={`Top 10 más baratas · ${capitalizar(st.fuel)}`}
                    filas={ranking}
                    seleccionadoId={st.seleccionadoNumero}
                    onSelect={(id) => dispatch({ type: "SELECT", numero: id })}
                    mostrarCategoria={false}
                    compacto={hayCercanas}
                  />
                  {hayCercanas && (
                    <NearbyList
                      titulo={
                        cercanasDentro >= 2
                          ? `${cercanasDentro} gasolineras en 2 km`
                          : "Más cercanas a ti"
                      }
                      items={cercanas}
                      seleccionadoId={st.seleccionadoNumero}
                      onSelect={(n) => dispatch({ type: "SELECT", numero: n })}
                    />
                  )}
                </div>

                <div className="order-1 flex flex-col gap-3 lg:order-2 lg:col-span-7 xl:col-span-6">
                  <MapToolbar
                    filtroCategoria={st.filtroCategoria}
                    onToggleFiltro={(c) => dispatch({ type: "TOGGLE_FILTRO", categoria: c })}
                    modoFijar={st.modoFijar}
                    tienePunto={!!st.punto}
                    onToggleFijar={() => dispatch({ type: "TOGGLE_MODO_FIJAR" })}
                    onUbicarme={(lat, lng, manual) =>
                      dispatch({ type: "SET_PUNTO", punto: { lat, lng, manual } })
                    }
                    onQuitarPunto={() => dispatch({ type: "CLEAR_PUNTO" })}
                  />
                  <div className="min-h-[420px] flex-1">
                    <LazyStationMap
                      estaciones={marcadores}
                      seleccionadoNumero={st.seleccionadoNumero}
                      filtroCategoria={st.filtroCategoria}
                      punto={st.punto}
                      modoFijar={st.modoFijar}
                      onSelect={onSelectEstacion}
                      onDeselect={onDeselectEstacion}
                      onFijarPunto={onFijarPunto}
                    />
                  </div>
                  {sinMapaCount > 0 && (
                    <p className="text-right text-xs text-ink-500">
                      Mapa: {marcadores.length} de {estacionesConPrecio.length} estaciones con coordenadas registradas.
                    </p>
                  )}
                </div>

                <div className="order-3 grid content-start gap-5 sm:grid-cols-2 lg:col-span-12 xl:col-span-3 xl:grid-cols-1">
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
                  <StationDetail
                    estacion={seleccionada}
                    categoria={seleccionadaCat}
                    fuel={st.fuel}
                    distanciaKm={distanciaSeleccion}
                    esBase={
                      !!st.seleccionadoNumero && st.baseNumero === st.seleccionadoNumero
                    }
                    onFijarBase={() =>
                      st.seleccionadoNumero &&
                      dispatch({ type: "SET_BASE", numero: st.seleccionadoNumero })
                    }
                  />
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
