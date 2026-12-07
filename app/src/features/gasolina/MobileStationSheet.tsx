import type { JSX } from "preact";
import { useRef } from "preact/hooks";

import { CategoryBadge } from "@/components/data/CategoryBadge";
import { SavingsBadge } from "@/components/data/SavingsBadge";
import {
  IconChevronLeft,
  IconChevronRight,
  IconCompare,
} from "@/components/ui/icons";
import { RouteLinks } from "@/features/gasolina/RouteLinks";
import { formatearPesos } from "@/lib/format";
import { CLASE_PRECIO, type Categoria } from "@/lib/precios";
import type { EstacionGasolina, TipoCombustible } from "@/lib/types";

interface Props {
  estacion: EstacionGasolina;
  categoria: Categoria;
  fuel: TipoCombustible;
  indice: number;
  total: number;
  etiquetaOrden: string;
  distanciaKm: number | null;
  dentroRadio?: boolean | null;
  precioMax: number | null;
  precioProm: number | null;
  litrosTanque: number;
  enComparativa: boolean;
  onToggleComparar: () => void;
  onPrev: () => void;
  onNext: () => void;
}

/**
 * Mobile floating bottom carousel card with horizontal swipe, explicit
 * `SavingsBadge` (`vs. máx.` + `ⓘ`), proximity badge, and `+ Comparar` action.
 */
export function MobileStationSheet({
  estacion,
  categoria,
  fuel,
  indice,
  total,
  etiquetaOrden,
  distanciaKm,
  dentroRadio,
  precioMax,
  precioProm,
  litrosTanque,
  enComparativa,
  onToggleComparar,
  onPrev,
  onNext,
}: Props) {
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  function onTouchStart(e: JSX.TargetedTouchEvent<HTMLDivElement>) {
    if (e.touches.length !== 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }

  function onTouchEnd(e: JSX.TargetedTouchEvent<HTMLDivElement>) {
    if (touchStartX.current == null || touchStartY.current == null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) onNext();
      else onPrev();
    }
  }

  const precio = estacion[fuel];
  const tieneCoords = estacion.latitud != null && estacion.longitud != null;

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      className="glass rounded-2xl border border-sand-200/90 p-3.5 shadow-xl"
    >
      {/* Top carousel stepper bar */}
      <div className="flex items-center justify-between gap-2 text-xs text-ink-500">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="tabular rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">
            #{indice + 1}
          </span>
          <span className="truncate font-medium">
            de {total} · {etiquetaOrden}
          </span>
          {dentroRadio === false && (
            <span className="shrink-0 rounded-full bg-sand-200 px-2 py-0.5 text-[10px] font-semibold text-ink-700">
              Fuera de radio
            </span>
          )}
        </div>

        {total > 1 && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              aria-label="Estación anterior"
              className="grid size-7 place-items-center rounded-full border border-sand-300 bg-surface text-ink-700 active:scale-95"
            >
              <IconChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Siguiente estación"
              className="grid size-7 place-items-center rounded-full border border-sand-300 bg-surface text-ink-700 active:scale-95"
            >
              <IconChevronRight className="size-4" />
            </button>
          </div>
        )}
      </div>

      {/* Main station info + hero price */}
      <div className="mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-ink-900">
            {estacion.nombre || estacion.numero}
          </h3>
          <p className="mt-0.5 truncate text-xs text-ink-500">
            {estacion.direccion || "Sin dirección registrada"}
          </p>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <CategoryBadge categoria={categoria} />
            {distanciaKm != null && (
              <span className="tabular rounded-full bg-sand-100 px-2 py-0.5 text-[11px] font-medium text-ink-700">
                A {distanciaKm.toFixed(1)} km
              </span>
            )}
            {precio != null && precioMax != null && precioProm != null && (
              <SavingsBadge
                precioEstacion={precio}
                precioMax={precioMax}
                precioProm={precioProm}
                litros={litrosTanque}
                compacto
              />
            )}
          </div>
        </div>

        <div className="shrink-0 text-right">
          <span
            className={`tabular block text-xl font-bold leading-tight ${CLASE_PRECIO[categoria]}`}
          >
            {precio != null ? formatearPesos(precio) : "—"}
          </span>
          <span className="text-[10px] font-medium uppercase tracking-wide text-ink-500">
            por litro
          </span>
        </div>
      </div>

      {/* 1-tap Route Buttons + Manual Compare Toggle */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-sand-200/70 pt-2.5">
        {tieneCoords ? (
          <RouteLinks
            lat={estacion.latitud!}
            lng={estacion.longitud!}
            nombre={estacion.nombre}
            compacto
          />
        ) : (
          <span className="text-xs text-ink-500">Sin coordenadas</span>
        )}

        <button
          type="button"
          onClick={onToggleComparar}
          aria-pressed={enComparativa}
          className={[
            "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
            enComparativa
              ? "border-brand-600 bg-brand-600 text-white"
              : "border-sand-300 bg-surface text-ink-700 hover:bg-sand-100",
          ].join(" ")}
        >
          <IconCompare className="size-3.5" />
          {enComparativa ? "Comparando" : "+ Comparar"}
        </button>
      </div>
    </div>
  );
}
