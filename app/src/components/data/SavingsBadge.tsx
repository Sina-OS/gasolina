import { useEffect, useRef, useState } from "preact/hooks";

import { IconInfo } from "@/components/ui/icons";
import { formatearPesos } from "@/lib/format";

interface Props {
  precioEstacion: number;
  precioMax: number;
  precioProm: number;
  litros: number;
  compacto?: boolean;
  tooltipPos?: "top" | "bottom";
}

/**
 * Explicit savings pill ("Ahorras $X vs. la más cara") with an interactive
 * `ⓘ` tooltip/popover (works on both mobile tap and desktop hover) detailing
 * exact tank savings against both the municipal maximum and municipal average.
 */
export function SavingsBadge({
  precioEstacion,
  precioMax,
  precioProm,
  litros,
  compacto = false,
  tooltipPos = "top",
}: Props) {
  const [abierto, setAbierto] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);

  const ahorroVsMax = (precioMax - precioEstacion) * litros;
  const ahorroVsProm = (precioProm - precioEstacion) * litros;

  useEffect(() => {
    if (!abierto) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [abierto]);

  if (ahorroVsMax <= 1) return null;

  return (
    <span
      ref={wrapRef}
      className="relative inline-flex items-center"
      onMouseEnter={() => setAbierto(true)}
      onMouseLeave={() => setAbierto(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setAbierto((v) => !v);
        }}
        aria-expanded={abierto}
        aria-label={`Detalle de ahorro: ${formatearPesos(ahorroVsMax)} frente a la estación más cara del municipio`}
        className={[
          "tabular inline-flex items-center gap-1 rounded-full bg-price-low/12 font-bold text-price-low transition-colors hover:bg-price-low/20",
          compacto ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs",
        ].join(" ")}
      >
        <span>
          Ahorras {formatearPesos(ahorroVsMax)}{" "}
          <span className="font-semibold opacity-90">
            {compacto ? "vs. máx." : "vs. la más cara"}
          </span>
        </span>
        <IconInfo className="size-3.5 shrink-0 opacity-80" />
      </button>

      {abierto && (
        <span
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className={[
            " left-0 z-50 w-56 rounded-xl border border-sand-200 bg-surface p-2.5 text-left text-[11px] font-normal leading-relaxed text-ink-700 shadow-lg absolute",
            tooltipPos === "bottom" ? "top-full mt-1.5" : "bottom-full mb-1.5",
          ].join(" ")}
        >
          <strong className="block font-semibold text-ink-900">
            Comparativa para {litros}&nbsp;L
          </strong>
          <span className="mt-1 block">
            • Vs. la más cara ({formatearPesos(precioMax)}/L):{" "}
            <strong className="tabular text-price-low">
              ahorras {formatearPesos(ahorroVsMax)}
            </strong>
          </span>
          <span className="block">
            • Vs. el promedio ({formatearPesos(precioProm)}/L):{" "}
            {ahorroVsProm >= 0.5 ? (
              <strong className="tabular text-price-low">
                ahorras {formatearPesos(ahorroVsProm)}
              </strong>
            ) : ahorroVsProm <= -0.5 ? (
              <strong className="tabular text-price-high">
                +{formatearPesos(Math.abs(ahorroVsProm))}
              </strong>
            ) : (
              <span>igual al promedio</span>
            )}
          </span>
        </span>
      )}
    </span>
  );
}
