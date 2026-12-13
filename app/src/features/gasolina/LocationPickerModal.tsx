import type { JSX } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import type { UbicacionReciente } from "@/hooks/useUbicacion";
import { capitalizar, normalizarBusqueda } from "@/lib/format";
import {
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconPin,
  IconSearch,
  IconTarget,
} from "@/components/ui/icons";

interface ParMunicipio {
  estado: string;
  municipio: string;
  estLabel: string;
  munLabel: string;
  munNorm: string;
  estNorm: string;
}

interface Props {
  abierto: boolean;
  catalogo: Record<string, string[]> | undefined;
  estadoActual: string;
  municipioActual: string;
  recientes: UbicacionReciente[];
  detectandoGps: boolean;
  onClose: () => void;
  onSelect: (estado: string, municipio: string) => void;
  onDetectarGps: () => void;
  onMoverPuntoEnMapa?: () => void;
}

/**
 * Full-screen mobile sheet / centered desktop command palette for nationwide
 * municipality & state selection. Uses `text-base` (16px) inputs so iOS Safari
 * never triggers forced viewport auto-zoom.
 */
export function LocationPickerModal({
  abierto,
  catalogo,
  estadoActual,
  municipioActual,
  recientes,
  detectandoGps,
  onClose,
  onSelect,
  onDetectarGps,
  onMoverPuntoEnMapa,
}: Props) {
  const [busqueda, setBusqueda] = useState("");
  const [estadoExplorado, setEstadoExplorado] = useState<string | null>(null);
  const [resaltado, setResaltado] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!abierto) return;
    setBusqueda("");
    setResaltado(0);
    setEstadoExplorado(estadoActual || null);
    // Focus search input only on fine-pointer desktop devices to avoid iOS keyboard pop-in jump
    if (window.matchMedia("(pointer: fine)").matches) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [abierto, estadoActual]);

  useEffect(() => {
    if (!abierto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [abierto, onClose]);

  const estadosOrdenados = useMemo(
    () => Object.keys(catalogo ?? {}).sort(),
    [catalogo],
  );

  const indiceNacional = useMemo<ParMunicipio[]>(() => {
    if (!catalogo) return [];
    const lista: ParMunicipio[] = [];
    for (const est of Object.keys(catalogo).sort()) {
      const estLabel = capitalizar(est);
      const estNorm = normalizarBusqueda(est);
      for (const mun of catalogo[est]) {
        lista.push({
          estado: est,
          municipio: mun,
          estLabel,
          munLabel: capitalizar(mun),
          munNorm: normalizarBusqueda(mun),
          estNorm,
        });
      }
    }
    return lista;
  }, [catalogo]);

  const resultadosBusqueda = useMemo<ParMunicipio[]>(() => {
    const q = normalizarBusqueda(busqueda);
    if (!q) return [];
    const exactStart: ParMunicipio[] = [];
    const stateMatch: ParMunicipio[] = [];
    const partial: ParMunicipio[] = [];

    for (const item of indiceNacional) {
      if (item.munNorm.startsWith(q)) {
        exactStart.push(item);
      } else if (`${item.munNorm} ${item.estNorm}`.includes(q)) {
        partial.push(item);
      } else if (item.estNorm.startsWith(q)) {
        stateMatch.push(item);
      }
      if (exactStart.length >= 30) break;
    }
    return [...exactStart, ...partial, ...stateMatch].slice(0, 30);
  }, [busqueda, indiceNacional]);

  if (!abierto) return null;

  function elegir(est: string, mun: string) {
    onSelect(est, mun);
    onClose();
  }

  function onInputKeyDown(e: JSX.TargetedKeyboardEvent<HTMLInputElement>) {
    if (!busqueda.trim()) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setResaltado((i) => Math.min(i + 1, Math.max(resultadosBusqueda.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setResaltado((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && resultadosBusqueda[resaltado]) {
      e.preventDefault();
      const item = resultadosBusqueda[resaltado];
      elegir(item.estado, item.municipio);
    }
  }

  const municipiosDelEstado = estadoExplorado ? (catalogo?.[estadoExplorado] ?? []) : [];

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-end justify-center bg-ink-900/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Seleccionar estado y municipio"
    >
      <div className="pb-safe flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-sand-200 bg-surface shadow-2xl sm:max-h-[80dvh] sm:max-w-lg sm:rounded-3xl">
        {/* Top handle on mobile + header */}
        <div className="border-b border-sand-200 px-4 pb-3 pt-2.5 sm:px-5 sm:pt-4">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-sand-300 sm:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink-900">¿Dónde cargas gasolina?</h2>
              <p className="text-xs text-ink-500">
                Busca directo tu municipio o explora los 32 estados
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar selector de ubicación"
              className="grid size-9 shrink-0 place-items-center rounded-full border border-sand-200 text-ink-700 hover:bg-sand-100"
            >
              <IconClose className="size-4" />
            </button>
          </div>

          {/* Search box — strictly 16px (`text-base`) on mobile to prevent iOS Safari zoom */}
          <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-sand-300 bg-sand-50 px-3.5 py-2.5 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20">
            <IconSearch className="size-4 shrink-0 text-ink-500" />
            <input
              ref={inputRef}
              type="search"
              name="municipio-search"
              autoComplete="off"
              spellcheck={false}
              value={busqueda}
              placeholder="Ej. Hermosillo, Zapopan, Tijuana, Benito Juárez…"
              onInput={(e) => {
                setBusqueda(e.currentTarget.value);
                setResaltado(0);
              }}
              onKeyDown={onInputKeyDown}
              className="w-full bg-transparent text-base text-ink-900 placeholder:text-ink-500/70 focus:outline-none sm:text-sm"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda("")}
                aria-label="Limpiar búsqueda"
                className="rounded-full px-1.5 text-sm font-semibold text-ink-500 hover:text-ink-900"
              >
                ×
              </button>
            )}
          </div>

          {/* 1-tap GPS or quick reference-point placement on current map */}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                onDetectarGps();
                onClose();
              }}
              disabled={detectandoGps}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100 disabled:opacity-50 dark:text-brand-200"
            >
              <IconPin className="size-3.5" />
              {detectandoGps ? "Detectando GPS…" : "Usar mi GPS"}
            </button>

            {municipioActual && onMoverPuntoEnMapa && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onMoverPuntoEnMapa();
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-sand-300 bg-surface px-3 py-2 text-xs font-semibold text-ink-700 transition-colors hover:bg-sand-100"
              >
                <IconTarget className="size-3.5" />
                Mover punto en mapa
              </button>
            )}
          </div>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5">
          {busqueda.trim() ? (
            resultadosBusqueda.length === 0 ? (
              <p className="py-10 text-center text-sm text-ink-500">
                No encontramos municipios activos que coincidan con «{busqueda}».
              </p>
            ) : (
              <ul className="space-y-1" role="listbox">
                {resultadosBusqueda.map((item, idx) => {
                  const activo =
                    item.estado === estadoActual && item.municipio === municipioActual;
                  const sel = idx === resaltado;
                  return (
                    <li key={`${item.estado}:${item.municipio}`}>
                      <button
                        type="button"
                        onClick={() => elegir(item.estado, item.municipio)}
                        onMouseEnter={() => setResaltado(idx)}
                        className={[
                          "flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors",
                          sel
                            ? "bg-brand-50 text-brand-700 dark:bg-sand-200 dark:text-ink-900"
                            : activo
                              ? "bg-sand-100 text-ink-900"
                              : "text-ink-700 hover:bg-sand-50",
                        ].join(" ")}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-ink-900">
                            {item.munLabel}
                          </span>
                          <span className="block truncate text-xs text-ink-500">
                            {item.estLabel}
                          </span>
                        </span>
                        <IconChevronRight className="size-4 shrink-0 text-ink-500" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            <div className="space-y-4">
              {/* Recent municipalities */}
              {recientes.length > 0 && (
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                    Recientes
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {recientes.map((r) => {
                      const esActual =
                        r.estado === estadoActual && r.municipio === municipioActual;
                      return (
                        <button
                          key={`${r.estado}:${r.municipio}`}
                          type="button"
                          onClick={() => elegir(r.estado, r.municipio)}
                          className={[
                            "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                            esActual
                              ? "border-brand-600 bg-brand-600 text-white"
                              : "border-sand-300 bg-sand-50 text-ink-700 hover:bg-sand-100",
                          ].join(" ")}
                        >
                          {capitalizar(r.municipio)}, {capitalizar(r.estado)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Browse by state vs state's municipalities */}
              {estadoExplorado ? (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setEstadoExplorado(null)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300"
                    >
                      <IconChevronLeft className="size-3.5" />
                      Todos los estados (32)
                    </button>
                    <span className="text-xs font-semibold text-ink-900">
                      {capitalizar(estadoExplorado)} ({municipiosDelEstado.length})
                    </span>
                  </div>
                  <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {municipiosDelEstado.map((mun) => {
                      const activo =
                        estadoExplorado === estadoActual && mun === municipioActual;
                      return (
                        <li key={mun}>
                          <button
                            type="button"
                            onClick={() => elegir(estadoExplorado, mun)}
                            className={[
                              "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors",
                              activo
                                ? "bg-brand-600 font-semibold text-white"
                                : "text-ink-700 hover:bg-sand-100",
                            ].join(" ")}
                          >
                            <span className="truncate">{capitalizar(mun)}</span>
                            <IconChevronRight className="size-3.5 shrink-0 opacity-60" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                    Explorar los 32 estados
                  </p>
                  <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {estadosOrdenados.map((est) => (
                      <li key={est}>
                        <button
                          type="button"
                          onClick={() => setEstadoExplorado(est)}
                          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium text-ink-900 transition-colors hover:bg-sand-100"
                        >
                          <span className="truncate">{capitalizar(est)}</span>
                          <span className="ml-2 shrink-0 rounded-full bg-sand-100 px-2 py-0.5 text-xs text-ink-500">
                            {catalogo?.[est]?.length ?? 0}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
