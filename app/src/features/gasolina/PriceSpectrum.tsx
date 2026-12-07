import { formatearPesos } from "@/lib/format";
import { CLASE_PRECIO, type Categoria } from "@/lib/precios";

interface Props {
  min: number;
  prom: number;
  max: number;
  count: number;
  precioSeleccionado?: number | null;
  categoriaSeleccionada?: Categoria | null;
  compacto?: boolean;
}

function posPct(valor: number, min: number, max: number): number {
  if (max <= min) return 50;
  const raw = ((valor - min) / (max - min)) * 100;
  return Math.max(2, Math.min(98, raw));
}

/**
 * Signature "Termómetro Municipal de Precios":
 * Compact cartographic gauge displaying min, average, max, station count,
 * and live percentile marker for the hovered/selected station.
 */
export function PriceSpectrum({
  min,
  prom,
  max,
  count,
  precioSeleccionado,
  categoriaSeleccionada,
  compacto = false,
}: Props) {
  const promLeft = posPct(prom, min, max);
  const selLeft =
    precioSeleccionado != null ? posPct(precioSeleccionado, min, max) : null;
  const spread = Math.max(0, max - min);

  return (
    <div
      className={[
        "rounded-[var(--radius-card)] border border-sand-200 bg-surface shadow-[var(--shadow-card)]",
        compacto ? "p-3.5" : "p-4",
      ].join(" ")}
    >
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-price-low">
            Mínimo
          </span>
          <span className="tabular text-lg font-bold text-price-low sm:text-xl">
            {formatearPesos(min)}
          </span>
        </div>

        <div className="text-center">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-500">
            Promedio · {count} est.
          </span>
          <span className="tabular text-sm font-semibold text-ink-900 sm:text-base">
            {formatearPesos(prom)}
          </span>
        </div>

        <div className="text-right">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-price-high">
            Máximo
          </span>
          <span className="tabular text-lg font-bold text-price-high sm:text-xl">
            {formatearPesos(max)}
          </span>
        </div>
      </div>

      {/* Spectrum track */}
      <div className="relative mt-3 pt-1">
        <div
          className="h-2.5 w-full overflow-hidden rounded-full"
          style={{
            background:
              "linear-gradient(90deg, var(--color-price-low) 0%, var(--color-price-mid) 52%, var(--color-price-high) 100%)",
          }}
          aria-hidden="true"
        />

        {/* Average tick */}
        <div
          className="pointer-events-none absolute top-0.5 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-ink-900/70"
          style={{ left: `${promLeft}%` }}
          title={`Promedio: ${formatearPesos(prom)}`}
          aria-hidden="true"
        />

        {/* Selected / hovered station live indicator */}
        {selLeft != null && precioSeleccionado != null && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2 transition-[left] duration-200 ease-out"
            style={{ left: `${selLeft}%` }}
            aria-hidden="true"
          >
            <span className="block size-4 rounded-full border-2 border-surface bg-brand-600 shadow-md ring-2 ring-brand-600/30" />
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-ink-500">
        {precioSeleccionado != null && categoriaSeleccionada ? (
          <span className="truncate">
            Selección:{" "}
            <strong className={`tabular ${CLASE_PRECIO[categoriaSeleccionada]}`}>
              {formatearPesos(precioSeleccionado)}
            </strong>{" "}
            ({categoriaSeleccionada})
          </span>
        ) : (
          <span>Brecha en tu municipio: {formatearPesos(spread)}/L</span>
        )}
        <span className="tabular shrink-0 font-medium text-price-low">
          Hasta {formatearPesos(spread * 40)} vs. máx. (40&nbsp;L)
        </span>
      </div>
    </div>
  );
}
