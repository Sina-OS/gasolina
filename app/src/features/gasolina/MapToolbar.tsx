import {
  IconCalculator,
  IconCheck,
  IconPin,
  IconTarget,
} from "@/components/ui/icons";
import { useI18n } from "@/lib/i18n";

interface Props {
  radioKm: 2 | 5;
  modoFijar: boolean;
  tienePunto: boolean;
  detectandoUbicacion: boolean;
  etiquetaTanqueMovil: string | null;
  calcMovilAbierta: boolean;
  onRadioChange: (radioKm: 2 | 5) => void;
  onToggleFijar: () => void;
  onUbicarme: () => void;
  onQuitarPunto: () => void;
  onEnfocarMasBarata: () => void;
  onToggleCalcMovil: () => void;
}

/**
 * Zero-scroll on-map floating controls (v1.4 Ergonomics Contract):
 * - Top-Left: Signature Emerald-Jade + Gold `★ Más barata` pill + Mobile live tank pill (`Tanque 40 L · $915`)
 * - Top-Right Corner Cluster: Compact vertical FABs for 1-tap `Ubicación` (auto-infers municipality),
 *   Search Radius (`2/5 km`), and Reference Pin
 */
export function MapToolbar({
  radioKm,
  modoFijar,
  tienePunto,
  detectandoUbicacion,
  etiquetaTanqueMovil,
  calcMovilAbierta,
  onRadioChange,
  onToggleFijar,
  onUbicarme,
  onQuitarPunto,
  onEnfocarMasBarata,
  onToggleCalcMovil,
}: Props) {
  const { t } = useI18n();

  const fabBase =
    "glass inline-flex items-center gap-1.5 rounded-full border border-sand-300/90 px-2.5 py-1.5 text-xs font-semibold text-ink-900 shadow-sm transition-colors hover:bg-surface sm:px-3";

  return (
    <div className="pointer-events-none space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        {/* TOP-LEFT CLUSTER: ★ Más barata + Mobile Live Tank Pill */}
        <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onEnfocarMasBarata}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-[#0b8066] px-3 py-1.5 text-xs font-bold text-[#fbf8f2] shadow-md transition-transform hover:bg-[#096b55] active:scale-95 dark:bg-[#0d9476] dark:hover:bg-[#0b7d63]"
          >
            <span className="text-star-gold" aria-hidden="true">
              ★
            </span>
            <span>{t.cheapestBtn}</span>
          </button>

          {etiquetaTanqueMovil && (
            <button
              type="button"
              onClick={onToggleCalcMovil}
              aria-expanded={calcMovilAbierta}
              className={[
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold shadow-sm transition-colors lg:hidden",
                calcMovilAbierta
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "glass border-sand-300/90 text-ink-900 hover:bg-surface",
              ].join(" ")}
            >
              <IconCalculator
                className={
                  calcMovilAbierta
                    ? "size-3.5 text-white"
                    : "size-3.5 text-brand-600 dark:text-brand-300"
                }
              />
              <span className="tabular">{etiquetaTanqueMovil}</span>
            </button>
          )}
        </div>

        {/* TOP-RIGHT CORNER ACTION CLUSTER: Ubicación + Radius + Reference Pin */}
        <div className="pointer-events-auto flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
          <button
            type="button"
            className={fabBase}
            onClick={onUbicarme}
            disabled={detectandoUbicacion}
            title={t.locationTitle}
          >
            <IconPin className="size-3.5 text-brand-600 dark:text-brand-300" />
            <span>{detectandoUbicacion ? t.locating : t.locationBtn}</span>
          </button>

          <div className="flex items-center gap-1">
            {tienePunto && (
              <button
                type="button"
                onClick={() => onRadioChange(radioKm === 2 ? 5 : 2)}
                title={t.radiusToggleTitle}
                className={`${fabBase} tabular`}
              >
                {radioKm}&nbsp;km
              </button>
            )}

            <button
              type="button"
              className={[
                fabBase,
                modoFijar ? "!border-brand-600 !bg-brand-600 !text-white" : "",
              ].join(" ")}
              onClick={onToggleFijar}
              aria-pressed={modoFijar}
              title={tienePunto ? t.pinMoveTitle : t.pinSetTitle}
            >
              {modoFijar ? (
                <IconCheck className="size-3.5" />
              ) : (
                <IconTarget className="size-3.5" />
              )}
              <span>
                {modoFijar ? t.pinTapMap : tienePunto ? t.pinMove : t.pinSet}
              </span>
            </button>

            {tienePunto && (
              <button
                type="button"
                aria-label={t.pinClearAria}
                title={t.pinClearAria}
                className="glass grid size-7 place-items-center rounded-full border border-sand-300/90 text-xs font-bold text-ink-700 shadow-sm hover:bg-surface hover:text-ink-900"
                onClick={onQuitarPunto}
              >
                ×
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
