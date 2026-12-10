import { IconClose, IconCompare } from "@/components/ui/icons";
import { RouteLinks } from "@/features/gasolina/RouteLinks";
import { formatearPesos } from "@/lib/format";
import { CLASE_PRECIO, type Categoria } from "@/lib/precios";
import type { EstacionGasolina, TipoCombustible } from "@/lib/types";

interface Props {
  estacion: EstacionGasolina;
  categoria: Categoria;
  fuel: TipoCombustible;
  distanciaKm: number | null;
  radioKm: number;
  enComparativa: boolean;
  onToggleComparar: () => void;
  onClose: () => void;
}

/**
 * Single minimalist floating station card shared across Mobile and Web.
 * Displays strictly what matters: name, prominent price, distance (with subtle
 * out-of-radius note), primary "Comparar / Quitar de comparativa" action, and navigation.
 */
export function StationDetail({
  estacion,
  categoria,
  fuel,
  distanciaKm,
  radioKm,
  enComparativa,
  onToggleComparar,
  onClose,
}: Props) {
  const precio = estacion[fuel];
  const tieneCoords = estacion.latitud != null && estacion.longitud != null;
  const fueraDeRadio = distanciaKm != null && distanciaKm > radioKm;

  return (
    <div className="glass rounded-2xl border border-sand-200/95 p-3.5 shadow-xl sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-ink-900 sm:text-base">
            {estacion.nombre || estacion.numero}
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
              className={`tabular block text-xl font-bold leading-none sm:text-2xl ${CLASE_PRECIO[categoria]}`}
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
        <button
          type="button"
          onClick={onToggleComparar}
          aria-pressed={enComparativa}
          className={[
            "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
            enComparativa
              ? "border-brand-600 bg-brand-600 text-white hover:bg-brand-700"
              : "border-sand-300 bg-surface text-ink-900 hover:bg-sand-100",
          ].join(" ")}
        >
          <IconCompare className="size-3.5" />
          {enComparativa ? "Quitar de comparativa" : "Comparar"}
        </button>

        {tieneCoords && (
          <RouteLinks
            lat={estacion.latitud!}
            lng={estacion.longitud!}
            nombre={estacion.nombre}
            compacto
          />
        )}
      </div>
    </div>
  );
}
