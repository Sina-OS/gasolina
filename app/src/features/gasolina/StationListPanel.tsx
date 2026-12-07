import { useMemo, useState } from "preact/hooks";

import { IconMap, IconNavigation, IconSearch } from "@/components/ui/icons";
import { urlsNavegacion } from "@/lib/geo";
import { formatearPesos, normalizarBusqueda } from "@/lib/format";
import { CLASE_PRECIO, type Categoria } from "@/lib/precios";

export type OrdenLista = "precio" | "cercania" | "balance";

export interface ItemEstacionLista {
  numero: string;
  nombre: string;
  direccion: string;
  precio: number;
  categoria: Categoria;
  distKm: number | null;
  ahorroTanqueMxn: number | null;
  lat: number | null;
  lng: number | null;
}

interface Props {
  items: ItemEstacionLista[];
  orden: OrdenLista;
  tienePunto: boolean;
  seleccionadoId: string | null;
  litrosTanque: number;
  mostrarBotonMapa?: boolean;
  onOrdenChange: (orden: OrdenLista) => void;
  onSelect: (numero: string, irAMapa?: boolean) => void;
  onHover?: (numero: string | null) => void;
}

const LIMITE_INICIAL = 25;

/**
 * Interactive station cards list with instant street/brand search,
 * smart detour-aware sorting ("Mejor balance"), hover-to-map sync,
 * and 1-tap route shortcuts.
 */
export function StationListPanel({
  items,
  orden,
  tienePunto,
  seleccionadoId,
  litrosTanque,
  mostrarBotonMapa = false,
  onOrdenChange,
  onSelect,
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

  const tabCls = (activo: boolean) =>
    [
      "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
      activo
        ? "bg-brand-600 text-white"
        : "border border-sand-300 bg-surface text-ink-700 hover:bg-sand-100",
    ].join(" ");

  return (
    <div className="rounded-[var(--radius-card)] border border-sand-200 bg-surface p-3.5 shadow-[var(--shadow-card)] sm:p-4">
      {/* Sort pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Ordenar estaciones">
          <button
            type="button"
            className={tabCls(orden === "precio")}
            onClick={() => onOrdenChange("precio")}
          >
            Más baratas
          </button>
          {tienePunto && (
            <>
              <button
                type="button"
                className={tabCls(orden === "balance")}
                onClick={() => onOrdenChange("balance")}
              >
                Mejor cerca
              </button>
              <button
                type="button"
                className={tabCls(orden === "cercania")}
                onClick={() => onOrdenChange("cercania")}
              >
                Distancia
              </button>
            </>
          )}
        </div>
        <span className="tabular text-xs font-medium text-ink-500">
          {filtrados.length} {filtrados.length === 1 ? "estación" : "estaciones"}
        </span>
      </div>

      {/* Instant street / station filter (`text-base` on mobile prevents iOS Safari zoom) */}
      {items.length > 5 && (
        <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-sand-200 bg-sand-50 px-3 py-1.5 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20">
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

      {/* Cards list */}
      {visibles.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-500">
          Ninguna estación coincide con «{filtroTexto}».
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {visibles.map((it, idx) => {
            const sel = it.numero === seleccionadoId;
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
                    sel
                      ? "border-brand-600/50 bg-brand-50/75 ring-1 ring-brand-600/30 dark:bg-sand-100"
                      : "border-sand-200 bg-surface hover:border-sand-300 hover:bg-sand-50/70",
                  ].join(" ")}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(it.numero, false)}
                    className="flex w-full items-start justify-between gap-3 text-left"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className={[
                          "tabular mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold",
                          idx === 0
                            ? "bg-price-low text-white"
                            : "bg-sand-100 text-ink-700",
                        ].join(" ")}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink-900">
                          {it.nombre}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-ink-500">
                          {it.direccion || it.numero}
                        </span>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {it.distKm != null && (
                            <span className="tabular rounded-full bg-sand-100 px-2 py-0.5 text-[11px] font-medium text-ink-700">
                              {it.distKm.toFixed(1)} km
                            </span>
                          )}
                          {it.ahorroTanqueMxn != null && it.ahorroTanqueMxn > 1 && (
                            <span className="tabular rounded-full bg-price-low/12 px-2 py-0.5 text-[11px] font-bold text-price-low">
                              Ahorras {formatearPesos(it.ahorroTanqueMxn)} ({litrosTanque}L)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <span
                        className={`tabular block text-base font-bold ${CLASE_PRECIO[it.categoria]}`}
                      >
                        {formatearPesos(it.precio)}
                      </span>
                      <span className="text-[10px] font-medium text-ink-500">
                        {it.categoria}
                      </span>
                    </div>
                  </button>

                  {/* Expanded quick actions when selected (or on mobile list) */}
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
          })}
        </ul>
      )}

      {!verTodas && filtrados.length > LIMITE_INICIAL && (
        <button
          type="button"
          onClick={() => setVerTodas(true)}
          className="mt-3 w-full rounded-xl border border-sand-300 bg-sand-50 py-2 text-xs font-semibold text-ink-700 hover:bg-sand-100"
        >
          Ver las {filtrados.length} estaciones del municipio
        </button>
      )}
    </div>
  );
}
