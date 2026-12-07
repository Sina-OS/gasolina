import { CategoryBadge } from "@/components/data/CategoryBadge";
import { SavingsBadge } from "@/components/data/SavingsBadge";
import { IconClose, IconCompare } from "@/components/ui/icons";
import { RouteLinks } from "@/features/gasolina/RouteLinks";
import { formatearPesos } from "@/lib/format";
import type { Categoria } from "@/lib/precios";
import type { EstacionGasolina, TipoCombustible } from "@/lib/types";

interface Props {
  estacion: EstacionGasolina | null;
  categoria: Categoria | null;
  fuel: TipoCombustible;
  distanciaKm: number | null;
  precioMax: number | null;
  precioProm: number | null;
  litrosRef?: number;
  enComparativa: boolean;
  onToggleComparar: () => void;
  onClose?: () => void;
}

const ETIQUETA_FUEL: Record<TipoCombustible, string> = {
  magna: "Magna",
  premium: "Premium",
  diesel: "Diésel",
};
const ORDEN_FUEL: TipoCombustible[] = ["magna", "premium", "diesel"];

export function StationDetail({
  estacion,
  categoria,
  fuel,
  distanciaKm,
  precioMax,
  precioProm,
  litrosRef = 40,
  enComparativa,
  onToggleComparar,
  onClose,
}: Props) {
  if (!estacion) {
    return (
      <div className="rounded-[var(--radius-card)] border border-dashed border-sand-300 bg-surface/60 p-4 text-center text-xs leading-relaxed text-ink-500">
        Selecciona una gasolinera en el mapa o el ranking para ver sus precios, o elige{" "}
        <strong>2 o más</strong> con <strong>Comparar</strong> para enfrentarlas mano a mano.
      </div>
    );
  }

  const tieneCoords = estacion.latitud != null && estacion.longitud != null;
  const precioActual = estacion[fuel];

  return (
    <div className="rounded-[var(--radius-card)] border border-sand-200 bg-surface p-3.5 shadow-[var(--shadow-card)] xl:p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {categoria && <CategoryBadge categoria={categoria} />}
            {distanciaKm != null && (
              <span className="tabular rounded-full bg-sand-100 px-2 py-0.5 text-[11px] font-medium text-ink-700">
                {distanciaKm.toFixed(1)} km
              </span>
            )}
            {precioActual != null && precioMax != null && precioProm != null && (
              <SavingsBadge
                precioEstacion={precioActual}
                precioMax={precioMax}
                precioProm={precioProm}
                litros={litrosRef}
                compacto
              />
            )}
          </div>
          <h3 className="mt-1.5 truncate text-sm font-semibold text-ink-900 xl:text-base">
            {estacion.nombre || "—"}
          </h3>
          <p className="mt-0.5 line-clamp-2 text-xs text-ink-500">
            {estacion.direccion || "Sin dirección registrada"} · {estacion.numero}
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Deseleccionar estación"
            className="grid size-7 shrink-0 place-items-center rounded-full border border-sand-200 text-ink-500 hover:bg-sand-100 hover:text-ink-900"
          >
            <IconClose className="size-3.5" />
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {ORDEN_FUEL.map((f) => {
          const activo = f === fuel;
          const valor = estacion[f];
          return (
            <div
              key={f}
              className={[
                "rounded-xl px-1.5 py-2 text-center transition-colors",
                activo
                  ? "border border-brand-600/30 bg-brand-50/70 dark:bg-brand-100/40"
                  : "bg-sand-50",
              ].join(" ")}
            >
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-ink-500">
                {ETIQUETA_FUEL[f]}
              </span>
              <span
                className={`tabular mt-0.5 block text-xs font-bold xl:text-sm ${
                  valor == null ? "text-ink-500" : activo ? "text-ink-900" : "text-ink-700"
                }`}
              >
                {valor == null ? "N/D" : formatearPesos(valor)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sand-200/70 pt-2.5">
        {tieneCoords ? (
          <RouteLinks
            lat={estacion.latitud!}
            lng={estacion.longitud!}
            nombre={estacion.nombre}
            compacto
          />
        ) : (
          <span className="text-xs text-ink-500">Sin pin en mapa</span>
        )}

        <button
          type="button"
          onClick={onToggleComparar}
          aria-pressed={enComparativa}
          className={[
            "inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors",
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
