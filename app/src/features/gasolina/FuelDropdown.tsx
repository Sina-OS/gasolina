import { useEffect, useRef, useState } from "preact/hooks";

import { IconCheck, IconChevronDown } from "@/components/ui/icons";
import { formatearPesos } from "@/lib/format";
import type { TipoCombustible } from "@/lib/types";

const FUELS: { key: TipoCombustible; label: string; desc: string }[] = [
  { key: "magna", label: "Magna", desc: "Regular (< 91 oct)" },
  { key: "premium", label: "Premium", desc: "Mayor octanaje (≥ 91)" },
  { key: "diesel", label: "Diésel", desc: "Automotriz" },
];

interface Props {
  fuel: TipoCombustible;
  disponibles: Set<TipoCombustible>;
  minPorFuel: Partial<Record<TipoCombustible, number>>;
  onChange: (fuel: TipoCombustible) => void;
}

/**
 * Compact header fuel dropdown (`Magna ▾`) replacing the wide 3-pill strip.
 * Keeps narrow 375px phone headers spacious while exposing live minimum prices inside the menu.
 */
export function FuelDropdown({
  fuel,
  disponibles,
  minPorFuel,
  onChange,
}: Props) {
  const [abierto, setAbierto] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbierto(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [abierto]);

  const actual = FUELS.find((f) => f.key === fuel) ?? FUELS[0];
  const minActual = minPorFuel[fuel];

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-label={`Combustible seleccionado: ${actual.label}`}
        className="inline-flex items-center gap-1.5 rounded-2xl border border-sand-300 bg-surface px-3 py-1.5 text-xs font-semibold text-ink-900 shadow-xs transition-colors hover:border-brand-600/50 hover:bg-sand-50 sm:px-3.5 sm:text-sm"
      >
        <span className="inline-block size-2 rounded-full bg-brand-600" aria-hidden="true" />
        <span>{actual.label}</span>
        {minActual != null && (
          <span className="tabular hidden text-xs font-semibold text-price-best sm:inline">
            · {formatearPesos(minActual)}
          </span>
        )}
        <IconChevronDown
          className={`size-3.5 text-ink-500 transition-transform ${
            abierto ? "rotate-180" : ""
          }`}
        />
      </button>

      {abierto && (
        <div
          role="listbox"
          aria-label="Seleccionar tipo de combustible"
          className="absolute right-0 top-full z-50 mt-1.5 w-56 overflow-hidden rounded-2xl border border-sand-200 bg-surface p-1.5 shadow-xl"
        >
          {FUELS.map((f) => {
            const disp = disponibles.has(f.key);
            const sel = f.key === fuel;
            const minP = minPorFuel[f.key];
            return (
              <button
                key={f.key}
                type="button"
                role="option"
                aria-selected={sel}
                disabled={!disp}
                onClick={() => {
                  onChange(f.key);
                  setAbierto(false);
                }}
                className={[
                  "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors",
                  "disabled:cursor-not-allowed disabled:opacity-40",
                  sel
                    ? "bg-brand-50 text-brand-700 dark:bg-sand-200 dark:text-ink-900"
                    : "text-ink-700 hover:bg-sand-50",
                ].join(" ")}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-900 sm:text-sm">
                    {f.label}
                    {sel && <IconCheck className="size-3.5 text-brand-600 dark:text-brand-300" />}
                  </span>
                  <span className="block text-[11px] text-ink-500">{f.desc}</span>
                </span>

                <span className="tabular shrink-0 text-xs font-bold text-price-best">
                  {minP != null ? `desde ${formatearPesos(minP)}` : "N/D"}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
