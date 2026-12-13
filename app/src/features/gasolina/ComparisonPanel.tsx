import type { JSX } from "preact";
import { useRef, useState } from "preact/hooks";

import {
  IconChevronDown,
  IconClose,
  IconCompare,
} from "@/components/ui/icons";
import { RouteLinks } from "@/features/gasolina/RouteLinks";
import { formatearNombreEstacion, formatearPesos } from "@/lib/format";
import type { EstacionGasolina, TipoCombustible } from "@/lib/types";

export interface EstacionComparada {
  estacion: EstacionGasolina;
  precio: number;
  distKm: number | null;
}

export interface EstacionSinCombustible {
  estacion: EstacionGasolina;
  distKm: number | null;
}

const ETIQUETA_FUEL: Record<TipoCombustible, string> = {
  magna: "Magna",
  premium: "Premium",
  diesel: "Diésel",
};

interface Props {
  /** Stations selling the active fuel, already sorted #1 (cheapest) -> #4 (priciest). */
  items: EstacionComparada[];
  /** Queued stations that do not report a price for the active fuel ("No vende Premium/Diésel"). */
  itemsSinPrecio: EstacionSinCombustible[];
  seleccionadoNumero?: string | null;
  puedeAgregarOtra: boolean;
  radioKm: number;
  fuel: TipoCombustible;
  calcTipo: "litros" | "pesos";
  calcMonto: number;
  variant: "panel" | "sheet";
  onAgregarOtra: () => void;
  onRemove: (numero: string) => void;
  onClear: () => void;
  onClosePanel: () => void;
  onFocusStation?: (numero: string) => void;
}

/**
 * Price-ranked (#1 cheapest -> #4 priciest) multi-station comparison panel:
 * - Full-row click target on every station card (Mobile minimizes beneath StationDetail; Web pans map)
 * - "+ Agregar otra" header action to re-arm chained map selection for 3/4 and 4/4
 * - All-ages plain delta copy ("Es $X.XX más cara que la #1")
 * - Unavailable-fuel honesty ("No vende Diésel" / "No vende Premium") on fuel switch
 */
export function ComparisonPanel({
  items,
  itemsSinPrecio,
  seleccionadoNumero,
  puedeAgregarOtra,
  radioKm,
  fuel,
  calcTipo,
  calcMonto,
  variant,
  onAgregarOtra,
  onRemove,
  onClear,
  onClosePanel,
  onFocusStation,
}: Props) {
  const [expandido, setExpandido] = useState(true);
  const touchStartY = useRef<number | null>(null);

  const totalCount = items.length + itemsSinPrecio.length;
  if (totalCount === 0) return null;

  const ganadora = items[0] ?? null;
  const retadoras = items.slice(1);
  const nombreFuel = ETIQUETA_FUEL[fuel];

  const montoEfectivo =
    calcMonto > 0 ? calcMonto : calcTipo === "litros" ? 40 : 500;
  const costoGanadora = ganadora
    ? calcTipo === "litros"
      ? montoEfectivo * ganadora.precio
      : montoEfectivo / ganadora.precio
    : 0;
  const textoCostoGanadora = ganadora
    ? calcTipo === "litros"
      ? formatearPesos(costoGanadora)
      : `${costoGanadora.toFixed(2)} L`
    : "";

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

  function handleCardKey(
    e: JSX.TargetedKeyboardEvent<HTMLDivElement>,
    numero: string,
  ) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onFocusStation?.(numero);
    }
  }

  const esSheet = variant === "sheet";
  const ganadoraFuera =
    ganadora?.distKm != null && ganadora.distKm > radioKm;
  const ganadoraNombre = ganadora
    ? formatearNombreEstacion(ganadora.estacion.nombre, ganadora.estacion.numero)
    : "";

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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-600 text-white">
            <IconCompare className="size-3.5" />
          </span>
          <div className="min-w-0">
            <h3 className="tabular truncate text-sm font-semibold text-ink-900">
              Comparativa ({totalCount}/4)
            </h3>
            <p className="text-[11px] text-ink-500">
              {calcTipo === "litros" ? `${montoEfectivo} L` : `$${montoEfectivo} MXN`} ·{" "}
              {nombreFuel}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {puedeAgregarOtra && (
            <button
              type="button"
              onClick={onAgregarOtra}
              className="rounded-full border border-brand-600/45 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100 dark:text-brand-200"
            >
              + Agregar otra
            </button>
          )}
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
            aria-label="Minimizar panel de comparativa"
            className="grid size-7 place-items-center rounded-full border border-sand-200 bg-surface text-ink-500 hover:bg-sand-100 hover:text-ink-900"
          >
            <IconClose className="size-3.5" />
          </button>
        </div>
      </div>

      {/* #1 Cheapest Selected Option — entire card row is clickable */}
      {ganadora ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => onFocusStation?.(ganadora.estacion.numero)}
          onKeyDown={(e) => handleCardKey(e, ganadora.estacion.numero)}
          className={[
            "mt-3 cursor-pointer rounded-xl border p-3 transition-colors",
            seleccionadoNumero === ganadora.estacion.numero
              ? "border-brand-600 bg-sand-50 ring-2 ring-brand-600/20"
              : "border-price-best/35 bg-sand-50 hover:border-price-best/70",
          ].join(" ")}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-price-best">
                <span className="text-amber-500" aria-hidden="true">
                  ★
                </span>
                {items.length > 1
                  ? "Opción #1 · La más barata"
                  : "Opción #1 elegida"}
              </span>
              <p className="mt-0.5 truncate text-sm font-semibold text-ink-900">
                {ganadoraNombre}
              </p>
              <p className="tabular truncate text-xs text-ink-500">
                {formatearPesos(ganadora.precio)}/L
                {ganadora.distKm != null
                  ? ` · ${ganadora.distKm.toFixed(1)} km${ganadoraFuera ? " (fuera)" : ""}`
                  : ""}
              </p>
            </div>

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
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(ganadora.estacion.numero);
                }}
                aria-label={`Quitar ${ganadoraNombre}`}
                className="grid size-6 place-items-center rounded-full text-ink-500 hover:bg-sand-200 hover:text-ink-900"
              >
                <IconClose className="size-3.5" />
              </button>
            </div>
          </div>

          {expandido &&
            ganadora.estacion.latitud != null &&
            ganadora.estacion.longitud != null && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mt-2.5 border-t border-sand-200/80 pt-2"
              >
                <RouteLinks
                  lat={ganadora.estacion.latitud}
                  lng={ganadora.estacion.longitud}
                  nombre={ganadoraNombre}
                  compacto
                />
              </div>
            )}
        </div>
      ) : (
        <p className="mt-3 rounded-xl border border-dashed border-sand-300 px-3 py-2.5 text-center text-xs text-ink-500">
          Ninguna de las estaciones elegidas vende <strong>{nombreFuel}</strong>.
        </p>
      )}

      {/* #2..#4 Ranked Challenger Options + Muted Unavailable-Fuel Stations */}
      {expandido ? (
        <div className="mt-2 max-h-60 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
          {retadoras.map((item, idx) => {
            const rank = idx + 2;
            const nombreItem = formatearNombreEstacion(
              item.estacion.nombre,
              item.estacion.numero,
            );
            const diffLitro = ganadora ? item.precio - ganadora.precio : 0;
            const mismoPrecio = Math.abs(diffLitro) < 0.005;
            const fuera = item.distKm != null && item.distKm > radioKm;
            const esActiva = seleccionadoNumero === item.estacion.numero;

            let etiquetaDelta = "";
            if (mismoPrecio) {
              etiquetaDelta = "Mismo precio que la #1";
            } else if (calcTipo === "litros") {
              const extraMxn = diffLitro * montoEfectivo;
              etiquetaDelta = `Es ${formatearPesos(extraMxn)} más cara que la #1 · +${formatearPesos(diffLitro)}/L`;
            } else {
              const litrosItem = montoEfectivo / item.precio;
              const litrosMenos = Math.max(0, costoGanadora - litrosItem);
              etiquetaDelta = `Rinde ${litrosMenos.toFixed(2)} L menos que la #1 · +${formatearPesos(diffLitro)}/L`;
            }

            const costoItemTxt =
              calcTipo === "litros"
                ? formatearPesos(item.precio * montoEfectivo)
                : `${(montoEfectivo / item.precio).toFixed(2)} L`;

            return (
              <div
                key={item.estacion.numero}
                role="button"
                tabIndex={0}
                onClick={() => onFocusStation?.(item.estacion.numero)}
                onKeyDown={(e) => handleCardKey(e, item.estacion.numero)}
                className={[
                  "cursor-pointer rounded-xl border bg-surface p-2.5 transition-colors",
                  esActiva
                    ? "border-brand-600 ring-2 ring-brand-600/20"
                    : "border-sand-200 hover:border-brand-600/45 hover:bg-sand-50/70",
                ].join(" ")}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="tabular shrink-0 rounded-md bg-sand-100 px-1.5 py-0.5 text-[11px] font-bold text-ink-700">
                        #{rank}
                      </span>
                      <p className="truncate text-xs font-semibold text-ink-900">
                        {nombreItem}
                      </p>
                    </div>
                    <p className="tabular mt-0.5 truncate text-[11px] text-ink-500">
                      {formatearPesos(item.precio)}/L
                      {item.distKm != null
                        ? ` · ${item.distKm.toFixed(1)} km${fuera ? " (fuera)" : ""}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="tabular text-sm font-semibold text-ink-700">
                      {costoItemTxt}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove(item.estacion.numero);
                      }}
                      aria-label={`Quitar ${nombreItem}`}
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
                      : "bg-price-high/10 text-price-high",
                  ].join(" ")}
                >
                  {etiquetaDelta}
                </p>
              </div>
            );
          })}

          {itemsSinPrecio.map((item) => {
            const nombreItem = formatearNombreEstacion(
              item.estacion.nombre,
              item.estacion.numero,
            );
            const tieneCoords =
              item.estacion.latitud != null && item.estacion.longitud != null;
            return (
              <div
                key={item.estacion.numero}
                role={tieneCoords ? "button" : undefined}
                tabIndex={tieneCoords ? 0 : undefined}
                onClick={() => {
                  if (tieneCoords) onFocusStation?.(item.estacion.numero);
                }}
                onKeyDown={(e) => {
                  if (tieneCoords) handleCardKey(e, item.estacion.numero);
                }}
                className={[
                  "rounded-xl border border-dashed border-sand-300 bg-sand-50/70 p-2.5 opacity-80",
                  tieneCoords ? "cursor-pointer hover:bg-sand-100/70" : "",
                ].join(" ")}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink-700">
                      {nombreItem}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-ink-500">
                      No vende {nombreFuel}
                      {item.distKm != null ? ` · ${item.distKm.toFixed(1)} km` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(item.estacion.numero);
                    }}
                    aria-label={`Quitar ${nombreItem}`}
                    className="grid size-6 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-sand-200 hover:text-ink-900"
                  >
                    <IconClose className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })}

          {items.length === 1 && itemsSinPrecio.length === 0 && puedeAgregarOtra && (
            <button
              type="button"
              onClick={onAgregarOtra}
              className="w-full rounded-xl border border-dashed border-brand-600/40 bg-brand-50/40 px-3 py-2 text-center text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-200"
            >
              + Toca aquí para elegir una 2.ª estación en el mapa
            </button>
          )}
        </div>
      ) : (
        (retadoras.length > 0 || itemsSinPrecio.length > 0) && (
          <button
            type="button"
            onClick={() => setExpandido(true)}
            className="tabular mt-2 w-full text-left text-xs font-semibold text-brand-700 dark:text-brand-300"
          >
            Toca para desplegar {retadoras.length + itemsSinPrecio.length}{" "}
            {retadoras.length + itemsSinPrecio.length === 1
              ? "estación más"
              : "estaciones más"}
          </button>
        )
      )}
    </div>
  );
}
