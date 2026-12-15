import { IconClose, IconCompare } from "@/components/ui/icons";
import { RouteLinks } from "@/features/gasolina/RouteLinks";
import { formatearNombreEstacion, formatearPesos } from "@/lib/format";
import { CLASE_PRECIO, type Categoria } from "@/lib/precios";
import type { EstacionGasolina, TipoCombustible } from "@/lib/types";

interface Props {
  estacion: EstacionGasolina;
  categoria: Categoria;
  fuel: TipoCombustible;
  distanciaKm: number | null;
  radioKm: number;
  esMasBarataRef?: boolean;
  enComparativa: boolean;
  comparadasCount: number;
  maxComparadas: number;
  mostrarVerComparativa: boolean;
  onToggleComparar: () => void;
  onAbrirComparativa: () => void;
  onClose: () => void;
}

/**
 * Single minimalist floating station card shared across Mobile and Web.
 * Displays clean station title, prominent price, distance, primary "Comparar" action,
 * direct "Ver comparativa (N)" shortcut when >= 2 stations are queued, and 1-tap routing.
 */
export function StationDetail({
  estacion,
  categoria,
  fuel,
  distanciaKm,
  radioKm,
  esMasBarataRef = false,
  enComparativa,
  comparadasCount,
  maxComparadas,
  mostrarVerComparativa,
  onToggleComparar,
  onAbrirComparativa,
  onClose,
}: Props) {
  const precio = estacion[fuel];
  const tieneCoords = estacion.latitud != null && estacion.longitud != null;
  const fueraDeRadio = distanciaKm != null && distanciaKm > radioKm;
  const nombreLimpio = formatearNombreEstacion(estacion.nombre, estacion.numero);
  const limiteAlcanzado = !enComparativa && comparadasCount >= maxComparadas;

  return (
    <div className="glass rounded-2xl border border-sand-200/95 p-3.5 shadow-xl sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {esMasBarataRef && (
            <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-[#0b8066] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white dark:bg-[#0d9476]">
              <span className="text-star-gold" aria-hidden="true">
                ★
              </span>
              La más barata
            </span>
          )}
          <h3 className="truncate text-sm font-semibold text-ink-900 sm:text-base">
            {nombreLimpio}
          </h3>
          <p className="mt-0.5 truncate text-xs text-ink-500">
            {estacion.direccion || estacion.numero}
          </p>
          {distanciaKm != null && (
            <p className="tabular mt-1 text-xs font-medium text-ink-700">
              A {distanciaKm.toFixed(1)}&nbsp;km
              {fueraDeRadio && (
                <span className="font-normal text-ink-500">
                  {" "}
                  · fuera del radio ({radioKm}&nbsp;km)
                </span>
              )}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-start gap-2">
          <div className="text-right">
            <span
              className={`tabular block text-xl font-bold leading-none sm:text-2xl ${
                esMasBarataRef ? "text-price-best" : CLASE_PRECIO[categoria]
              }`}
            >
              {precio != null ? formatearPesos(precio) : "—"}
            </span>
            <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-wide text-ink-500">
              por litro
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar tarjeta de estación"
            className="grid size-7 place-items-center rounded-full border border-sand-200 bg-surface/80 text-ink-500 hover:bg-sand-100 hover:text-ink-900"
          >
            <IconClose className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sand-200/80 pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleComparar}
            disabled={limiteAlcanzado}
            aria-pressed={enComparativa}
            className={[
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45",
              enComparativa
                ? "border-brand-600 bg-brand-600 text-white hover:bg-brand-700"
                : "border-sand-300 bg-surface text-ink-900 hover:bg-sand-100",
            ].join(" ")}
          >
            <IconCompare className="size-3.5" />
            {enComparativa
              ? "Quitar"
              : limiteAlcanzado
                ? "Máx. 4"
                : comparadasCount > 0
                  ? "+ A comparativa"
                  : "Comparar"}
          </button>

          {mostrarVerComparativa && comparadasCount >= 2 && (
            <button
              type="button"
              onClick={onAbrirComparativa}
              className="tabular inline-flex items-center gap-1 rounded-full border border-brand-600/40 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100 dark:text-brand-200"
            >
              Ver comparativa ({comparadasCount})
            </button>
          )}
        </div>

        {tieneCoords && (
          <RouteLinks
            lat={estacion.latitud!}
            lng={estacion.longitud!}
            nombre={nombreLimpio}
            compacto
          />
        )}
      </div>
    </div>
  );
}
