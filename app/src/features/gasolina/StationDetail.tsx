import { CategoryBadge } from "@/components/data/CategoryBadge";
import { IconClose } from "@/components/ui/icons";
import { RouteLinks } from "@/features/gasolina/RouteLinks";
import { formatearPesos } from "@/lib/format";
import type { Categoria } from "@/lib/precios";
import type { EstacionGasolina, TipoCombustible } from "@/lib/types";

interface Props {
  estacion: EstacionGasolina | null;
  categoria: Categoria | null;
  fuel: TipoCombustible;
  distanciaKm: number | null;
  ahorroTanqueMxn?: number | null;
  litrosRef?: number;
  esBase: boolean;
  onFijarBase: () => void;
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
  ahorroTanqueMxn,
  litrosRef = 40,
  esBase,
  onFijarBase,
  onClose,
}: Props) {
  if (!estacion) {
    return (
      <div className="rounded-[var(--radius-card)] border border-dashed border-sand-300 bg-surface/60 p-5 text-center text-sm text-ink-500">
        Toca una gasolinera en el mapa o el ranking para inspeccionar sus precios y abrir ruta.
      </div>
    );
  }

  const tieneCoords = estacion.latitud != null && estacion.longitud != null;

  return (
    <div className="rounded-[var(--radius-card)] border border-sand-200 bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {categoria && <CategoryBadge categoria={categoria} />}
            {distanciaKm != null && (
              <span className="tabular rounded-full bg-sand-100 px-2 py-0.5 text-xs font-medium text-ink-700">
                {distanciaKm.toFixed(1)} km
              </span>
            )}
            {ahorroTanqueMxn != null && ahorroTanqueMxn > 1 && (
              <span className="tabular rounded-full bg-price-low/12 px-2 py-0.5 text-xs font-semibold text-price-low">
                Ahorras {formatearPesos(ahorroTanqueMxn)} ({litrosRef}L)
              </span>
            )}
          </div>
          <h3 className="mt-1.5 truncate text-base font-semibold text-ink-900 sm:text-lg">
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
            aria-label="Cerrar detalle de estación"
            className="grid size-8 shrink-0 place-items-center rounded-full border border-sand-200 text-ink-500 hover:bg-sand-100 hover:text-ink-900"
          >
            <IconClose className="size-4" />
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
                "rounded-xl px-2 py-2 text-center transition-colors",
                activo
                  ? "border border-brand-600/30 bg-brand-50/70 dark:bg-brand-100/40"
                  : "bg-sand-50",
              ].join(" ")}
            >
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-ink-500">
                {ETIQUETA_FUEL[f]}
              </span>
              <span
                className={`tabular mt-0.5 block text-sm font-bold ${
                  valor == null ? "text-ink-500" : activo ? "text-ink-900" : "text-ink-700"
                }`}
              >
                {valor == null ? "N/D" : formatearPesos(valor)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
        {tieneCoords ? (
          <RouteLinks
            lat={estacion.latitud!}
            lng={estacion.longitud!}
            nombre={estacion.nombre}
            compacto
          />
        ) : (
          <span className="text-xs text-ink-500">Sin coordenadas en mapa</span>
        )}

        <button
          type="button"
          onClick={onFijarBase}
          className={[
            "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
            esBase
              ? "border-brand-600 bg-brand-50 text-brand-700 dark:text-brand-200"
              : "border-sand-300 bg-surface text-ink-700 hover:bg-sand-100",
          ].join(" ")}
        >
          {esBase ? "✓ Base activa" : "Comparar base"}
        </button>
      </div>
    </div>
  );
}
