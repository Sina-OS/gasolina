import { useMemo, useState } from "preact/hooks";

import { SavingsBadge } from "@/components/data/SavingsBadge";
import {
  IconCompare,
  IconMap,
  IconNavigation,
  IconSearch,
} from "@/components/ui/icons";
import type { ModoOrden } from "@/features/gasolina/useGasolinaState";
import { urlsNavegacion } from "@/lib/geo";
import { formatearPesos, normalizarBusqueda } from "@/lib/format";
import { CLASE_PRECIO, type Categoria } from "@/lib/precios";

export interface ItemEstacionLista {
  numero: string;
  nombre: string;
  direccion: string;
  precio: number;
  categoria: Categoria;
  distKm: number | null;
  dentroRadio: boolean;
  lat: number | null;
  lng: number | null;
}

interface Props {
  items: ItemEstacionLista[];
  orden: ModoOrden;
  radioKm: 2 | 5;
  tienePunto: boolean;
  seleccionadoId: string | null;
  comparadasIds: string[];
  precioMax: number;
  precioProm: number;
  litrosTanque: number;
  mostrarBotonMapa?: boolean;
  onAmpliarRadio?: () => void;
  onSelect: (numero: string, irAMapa?: boolean) => void;
  onToggleComparar: (numero: string) => void;
  onHover?: (numero: string | null) => void;
}

const LIMITE_INICIAL = 25;

/**
 * Station ranking & proximity panel:
 * - Sort/mode controls now live directly on the Map overlay; this panel reflects them seamlessly.
 * - In unified "Cerca" mode, stations within `radioKm` appear first as the primary section,
 *   while stations outside `radioKm` render below a clear visual divider as secondary items.
 * - Internal vertical scroll on Desktop keeps the right-hand Calculator visible above the fold.
 */
export function StationListPanel({
  items,
  orden,
  radioKm,
  tienePunto,
  seleccionadoId,
  comparadasIds,
  precioMax,
  precioProm,
  litrosTanque,
  mostrarBotonMapa = false,
  onAmpliarRadio,
  onSelect,
  onToggleComparar,
  onHover,
}: Props) {
  const [filtroTexto, setFiltroTexto] = useState("");
  const [verTodas, setVerTodas] = useState(false);

  const filtrados = useMemo(() => {
    const q = normalizarBusqueda(filtroTexto);
    if (!q) return items;
    return items.filter((it) =>
      normalizarBusqueda(`${it.nombre} ${it.direccion} ${it.numero}`).includes(q),
    );
  }, [items, filtroTexto]);

  const visibles = verTodas ? filtrados : filtrados.slice(0, LIMITE_INICIAL);

  const usarSeparacionRadio = orden === "cerca" && tienePunto;
  const primarias = usarSeparacionRadio
    ? visibles.filter((x) => x.dentroRadio)
    : visibles;
  const secundarias = usarSeparacionRadio
    ? visibles.filter((x) => !x.dentroRadio)
    : [];

  const setComparadas = useMemo(() => new Set(comparadasIds), [comparadasIds]);

  function renderCard(it: ItemEstacionLista, rankIdx: number, esSecundaria: boolean) {
    const sel = it.numero === seleccionadoId;
    const enComp = setComparadas.has(it.numero);
    const rutas =
      it.lat != null && it.lng != null
        ? urlsNavegacion(it.lat, it.lng, it.nombre)
        : null;

    return (
      <li
        key={it.numero}
        onMouseEnter={() => onHover?.(it.numero)}
        onMouseLeave={() => onHover?.(null)}
      >
        <div
          className={[
            "rounded-2xl border p-3 transition-colors",
            sel || enComp
              ? "border-brand-600/50 bg-brand-50/75 ring-1 ring-brand-600/30 dark:bg-sand-100"
              : esSecundaria
                ? "border-sand-200/80 bg-sand-50/60 opacity-85 hover:opacity-100"
                : "border-sand-200 bg-surface hover:border-sand-300 hover:bg-sand-50/70",
          ].join(" ")}
        >
          <button
            type="button"
            onClick={() => onSelect(it.numero, false)}
            className="flex w-full items-start justify-between gap-2.5 text-left"
          >
            <div className="flex min-w-0 items-start gap-2">
              <span
                className={[
                  "tabular mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold",
                  enComp
                    ? "bg-brand-600 text-white"
                    : rankIdx === 0 && !esSecundaria
                      ? "bg-price-low text-white"
                      : "bg-sand-100 text-ink-700",
                ].join(" ")}
              >
                {rankIdx + 1}
              </span>
              <div className="min-w-0">
                <span className="block truncate text-xs font-semibold text-ink-900 sm:text-sm">
                  {it.nombre}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-ink-500">
                  {it.direccion || it.numero}
                </span>
              </div>
            </div>

            <div className="shrink-0 text-right">
              <span
                className={`tabular block text-sm font-bold sm:text-base ${CLASE_PRECIO[it.categoria]}`}
              >
                {formatearPesos(it.precio)}
              </span>
              {it.distKm != null ? (
                <span className="tabular text-[11px] font-medium text-ink-500">
                  {it.distKm.toFixed(1)} km
                </span>
              ) : (
                <span className="text-[10px] font-medium text-ink-500">
                  {it.categoria}
                </span>
              )}
            </div>
          </button>

          {/* Savings pill + `+ Comparar` action row */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 pl-8">
            <SavingsBadge
              precioEstacion={it.precio}
              precioMax={precioMax}
              precioProm={precioProm}
              litros={litrosTanque}
              compacto
              tooltipPos={rankIdx === 0 ? "bottom" : "top"}
            />

            <button
              type="button"
              onClick={() => onToggleComparar(it.numero)}
              aria-pressed={enComp}
              className={[
                "ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors",
                enComp
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-sand-300 bg-surface text-ink-700 hover:bg-sand-100",
              ].join(" ")}
            >
              <IconCompare className="size-3" />
              {enComp ? "Comparando" : "Comparar"}
            </button>
          </div>

          {/* Expanded route shortcuts when selected (or on mobile list) */}
          {(sel || mostrarBotonMapa) && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-sand-200/80 pt-2">
              {mostrarBotonMapa && it.lat != null && it.lng != null && (
                <button
                  type="button"
                  onClick={() => onSelect(it.numero, true)}
                  className="inline-flex items-center gap-1 rounded-full border border-sand-300 bg-surface px-2.5 py-1 text-xs font-semibold text-ink-700 hover:bg-sand-100"
                >
                  <IconMap className="size-3.5" />
                  Ver en mapa
                </button>
              )}

              {rutas && (
                <div className="flex flex-wrap items-center gap-1">
                  {rutas.map((r, rIdx) => (
                    <a
                      key={r.id}
                      href={r.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={[
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
                        rIdx === 0
                          ? "bg-brand-600 text-white hover:bg-brand-700"
                          : "border border-sand-300 bg-surface text-ink-700 hover:bg-sand-100",
                      ].join(" ")}
                    >
                      {rIdx === 0 && <IconNavigation className="size-3" />}
                      {r.shortLabel}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </li>
    );
  }

  return (
    <div className="flex flex-col rounded-[var(--radius-card)] border border-sand-200 bg-surface p-3.5 shadow-[var(--shadow-card)] lg:max-h-[calc(100dvh-16rem)]">
      {/* Contextual Header */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink-900">
          {usarSeparacionRadio
            ? `Cercanas (radio ${radioKm} km)`
            : "Ranking más baratas"}
        </h3>
        <span className="tabular text-xs font-medium text-ink-500">
          {filtrados.length} {filtrados.length === 1 ? "estación" : "estaciones"}
        </span>
      </div>

      {/* Instant street / station filter */}
      {items.length > 5 && (
        <div className="mt-2 flex items-center gap-2 rounded-xl border border-sand-200 bg-sand-50 px-3 py-1.5 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20">
          <IconSearch className="size-3.5 shrink-0 text-ink-500" />
          <input
            type="search"
            name="filtro-estacion"
            autoComplete="off"
            spellcheck={false}
            value={filtroTexto}
            placeholder="Filtrar por nombre, colonia o avenida…"
            onInput={(e) => {
              setFiltroTexto(e.currentTarget.value);
              setVerTodas(false);
            }}
            className="w-full bg-transparent text-base text-ink-900 placeholder:text-ink-500/70 focus:outline-none sm:text-xs"
          />
          {filtroTexto && (
            <button
              type="button"
              onClick={() => setFiltroTexto("")}
              aria-label="Limpiar filtro"
              className="text-sm font-semibold text-ink-500 hover:text-ink-900"
            >
              ×
            </button>
          )}
        </div>
      )}

      {/* Internally scrollable body on desktop */}
      <div className="mt-2.5 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5">
        {visibles.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-500">
            Ninguna estación coincide con «{filtroTexto}».
          </p>
        ) : (
          <div className="space-y-3">
            {/* Primary group (all stations in price mode, or <= radioKm in proximity mode) */}
            {usarSeparacionRadio && primarias.length === 0 ? (
              <div className="rounded-xl border border-dashed border-sand-300 bg-sand-50 p-3 text-center">
                <p className="text-xs font-medium text-ink-700">
                  No hay estaciones dentro de {radioKm}&nbsp;km de tu punto.
                </p>
                {radioKm === 2 && onAmpliarRadio && (
                  <button
                    type="button"
                    onClick={onAmpliarRadio}
                    className="mt-1.5 rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white hover:bg-brand-700"
                  >
                    Ampliar radio a 5 km
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-2">
                {primarias.map((it, idx) => renderCard(it, idx, false))}
              </ul>
            )}

            {/* Visually separated secondary group (> radioKm) */}
            {usarSeparacionRadio && secundarias.length > 0 && (
              <div>
                <div className="my-2.5 flex items-center gap-2">
                  <span className="h-px flex-1 bg-sand-200" aria-hidden="true" />
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                    Fuera de tu radio (&gt; {radioKm}&nbsp;km)
                  </span>
                  <span className="h-px flex-1 bg-sand-200" aria-hidden="true" />
                </div>
                <ul className="space-y-2">
                  {secundarias.map((it, idx) =>
                    renderCard(it, primarias.length + idx, true),
                  )}
                </ul>
              </div>
            )}

            {!verTodas && filtrados.length > LIMITE_INICIAL && (
              <button
                type="button"
                onClick={() => setVerTodas(true)}
                className="w-full rounded-xl border border-sand-300 bg-sand-50 py-2 text-xs font-semibold text-ink-700 hover:bg-sand-100"
              >
                Ver las {filtrados.length} estaciones del municipio
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
