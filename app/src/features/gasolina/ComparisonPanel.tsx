import type { JSX } from "preact";
import { useRef, useState } from "preact/hooks";

import {
  IconChevronDown,
  IconClose,
  IconCompare,
} from "@/components/ui/icons";
import { RouteLinks } from "@/features/gasolina/RouteLinks";
import { formatearPesos } from "@/lib/format";
import type { EstacionGasolina, TipoCombustible } from "@/lib/types";

export interface EstacionComparada {
  estacion: EstacionGasolina;
  precio: number;
  distKm: number | null;
}

interface Props {
  items: EstacionComparada[];
  radioKm: number;
  fuel: TipoCombustible;
  calcTipo: "litros" | "pesos";
  calcMonto: number;
  variant: "panel" | "sheet";
  onRemove: (numero: string) => void;
  onClear: () => void;
  onClosePanel: () => void;
  onFocusStation?: (numero: string) => void;
}

/**
 * Frictionless multi-station comparison panel (works identically for pins inside
 * or outside the active radius). Supports 1+ stations, collapsible mobile sheet,
 * and closing the panel without wiping the queued stations.
 */
export function ComparisonPanel({
  items,
  radioKm,
  fuel,
  calcTipo,
  calcMonto,
  variant,
  onRemove,
  onClear,
  onClosePanel,
  onFocusStation,
}: Props) {
  const [expandido, setExpandido] = useState(true);
  const touchStartY = useRef<number | null>(null);

  if (items.length === 0) return null;

  const ordenadas = [...items].sort(
    (a, b) => a.precio - b.precio || (a.distKm ?? 999) - (b.distKm ?? 999),
  );
  const ganadora = ordenadas[0];
  const retadoras = ordenadas.slice(1);

  const montoEfectivo =
    calcMonto > 0 ? calcMonto : calcTipo === "litros" ? 40 : 500;
  const costoGanadora =
    calcTipo === "litros"
      ? montoEfectivo * ganadora.precio
      : montoEfectivo / ganadora.precio;
  const textoCostoGanadora =
    calcTipo === "litros"
      ? formatearPesos(costoGanadora)
      : `${costoGanadora.toFixed(2)} L`;

  function onTouchStart(e: JSX.TargetedTouchEvent<HTMLDivElement>) {
    if (variant !== "sheet" || e.touches.length !== 1) return;
    touchStartY.current = e.touches[0].clientY;
  }

  function onTouchEnd(e: JSX.TargetedTouchEvent<HTMLDivElement>) {
    if (variant !== "sheet" || touchStartY.current == null) return;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    touchStartY.current = null;
    if (dy > 40) setExpandido(false);
    else if (dy < -40) setExpandido(true);
  }

  const esSheet = variant === "sheet";
  const ganadoraFuera =
    ganadora.distKm != null && ganadora.distKm > radioKm;

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      className={[
        "border border-sand-200 bg-surface shadow-xl",
        esSheet
          ? "glass rounded-2xl p-3.5"
          : "rounded-[var(--radius-card)] p-4 shadow-[var(--shadow-card)]",
      ].join(" ")}
    >
      {esSheet && (
        <button
          type="button"
          onClick={() => setExpandido((v) => !v)}
          aria-label={expandido ? "Contraer comparativa" : "Expandir comparativa"}
          className="mb-1.5 flex w-full justify-center py-0.5"
        >
          <span className="h-1 w-10 rounded-full bg-sand-300" />
        </button>
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-600 text-white">
            <IconCompare className="size-3.5" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-ink-900">
              Comparativa ({items.length})
            </h3>
            <p className="text-[11px] text-ink-500">
              {calcTipo === "litros" ? `${montoEfectivo} L` : `$${montoEfectivo} MXN`} ·{" "}
              {fuel.toUpperCase()}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onClear}
            className="rounded-full border border-sand-300 bg-sand-50 px-2.5 py-1 text-xs font-semibold text-ink-700 hover:bg-sand-100"
          >
            Limpiar
          </button>
          {esSheet && (
            <button
              type="button"
              onClick={() => setExpandido((v) => !v)}
              aria-label={expandido ? "Ver resumen compacto" : "Desplegar detalle"}
              className="grid size-7 place-items-center rounded-full border border-sand-200 bg-surface text-ink-700"
            >
              <IconChevronDown
                className={`size-4 transition-transform ${expandido ? "" : "rotate-180"}`}
              />
            </button>
          )}
          <button
            type="button"
            onClick={onClosePanel}
            aria-label="Ocultar panel de comparativa"
            className="grid size-7 place-items-center rounded-full border border-sand-200 bg-surface text-ink-500 hover:bg-sand-100 hover:text-ink-900"
          >
            <IconClose className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Best Selected Option */}
      <div className="mt-3 rounded-xl border border-price-low/30 bg-sand-50 p-3">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onFocusStation?.(ganadora.estacion.numero)}
            className="min-w-0 text-left"
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-price-low">
              {items.length > 1 ? "★ Mejor opción elegida" : "1.ª estación elegida"}
            </span>
            <p className="mt-0.5 truncate text-sm font-semibold text-ink-900">
              {ganadora.estacion.nombre}
            </p>
            <p className="truncate text-xs text-ink-500">
              {formatearPesos(ganadora.precio)}/L
              {ganadora.distKm != null
                ? ` · ${ganadora.distKm.toFixed(1)} km${ganadoraFuera ? " (fuera)" : ""}`
                : ""}
            </p>
          </button>

          <div className="flex shrink-0 items-start gap-1.5">
            <div className="text-right">
              <span className="tabular block text-lg font-bold text-ink-900">
                {textoCostoGanadora}
              </span>
              <span className="text-[10px] text-ink-500">
                {calcTipo === "litros" ? `en ${montoEfectivo} L` : "rendimiento"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onRemove(ganadora.estacion.numero)}
              aria-label={`Quitar ${ganadora.estacion.nombre}`}
              className="grid size-6 place-items-center rounded-full text-ink-500 hover:bg-sand-200 hover:text-ink-900"
            >
              <IconClose className="size-3.5" />
            </button>
          </div>
        </div>

        {expandido &&
          ganadora.estacion.latitud != null &&
          ganadora.estacion.longitud != null && (
            <div className="mt-2.5 border-t border-sand-200/80 pt-2">
              <RouteLinks
                lat={ganadora.estacion.latitud}
                lng={ganadora.estacion.longitud}
                nombre={ganadora.estacion.nombre}
                compacto
              />
            </div>
          )}
      </div>

      {items.length === 1 ? (
        <p className="mt-2.5 rounded-xl border border-dashed border-sand-300 px-3 py-2 text-center text-xs text-ink-500">
          Toca cualquier otro pin en el mapa y pulsa <strong>«Comparar»</strong> para ver la diferencia.
        </p>
      ) : expandido ? (
        <div className="mt-2 max-h-56 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
          {retadoras.map((item) => {
            const diffLitro = item.precio - ganadora.precio;
            const mismoPrecio = Math.abs(diffLitro) < 0.005;
            const fuera = item.distKm != null && item.distKm > radioKm;

            let etiquetaDelta = "";
            if (mismoPrecio) {
              etiquetaDelta = "Mismo precio por litro";
            } else if (calcTipo === "litros") {
              const extraMxn = diffLitro * montoEfectivo;
              const pct = ((extraMxn / (item.precio * montoEfectivo)) * 100).toFixed(1);
              etiquetaDelta = `Ahorras ${formatearPesos(extraMxn)} (${pct}%) en la mejor opción`;
            } else {
              const litrosItem = montoEfectivo / item.precio;
              const litrosMas = costoGanadora - litrosItem;
              etiquetaDelta = `+${litrosMas.toFixed(2)} L más en la mejor opción`;
            }

            const costoItemTxt =
              calcTipo === "litros"
                ? formatearPesos(item.precio * montoEfectivo)
                : `${(montoEfectivo / item.precio).toFixed(2)} L`;

            return (
              <div
                key={item.estacion.numero}
                className="rounded-xl border border-sand-200 bg-surface p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onFocusStation?.(item.estacion.numero)}
                    className="min-w-0 text-left"
                  >
                    <p className="truncate text-xs font-semibold text-ink-900">
                      {item.estacion.nombre}
                    </p>
                    <p className="truncate text-[11px] text-ink-500">
                      {formatearPesos(item.precio)}/L
                      {item.distKm != null
                        ? ` · ${item.distKm.toFixed(1)} km${fuera ? " (fuera)" : ""}`
                        : ""}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="tabular text-sm font-semibold text-ink-700">
                      {costoItemTxt}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemove(item.estacion.numero)}
                      aria-label={`Quitar ${item.estacion.nombre}`}
                      className="grid size-6 place-items-center rounded-full text-ink-500 hover:bg-sand-100 hover:text-ink-900"
                    >
                      <IconClose className="size-3.5" />
                    </button>
                  </div>
                </div>

                <p
                  className={[
                    "tabular mt-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold",
                    mismoPrecio
                      ? "bg-sand-100 text-ink-700"
                      : "bg-price-low/12 text-price-low",
                  ].join(" ")}
                >
                  {etiquetaDelta}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="tabular mt-2 text-xs font-semibold text-price-low">
          Toca para desplegar {retadoras.length}{" "}
          {retadoras.length === 1 ? "estación comparada" : "estaciones comparadas"}
        </p>
      )}
    </div>
  );
}
