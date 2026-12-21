import { useEffect, useRef, useState } from "preact/hooks";

import { IconCheck, IconChevronDown } from "@/components/ui/icons";
import { formatearPesos } from "@/lib/format";
import { etiquetaFuel, useI18n } from "@/lib/i18n";
import type { TipoCombustible } from "@/lib/types";

const FUEL_KEYS: TipoCombustible[] = ["magna", "premium", "diesel"];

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
  const { lang, t } = useI18n();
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

  const descPorFuel: Record<TipoCombustible, string> = {
    magna: t.fuelDescMagna,
    premium: t.fuelDescPremium,
    diesel: t.fuelDescDiesel,
  };

  const etiquetaCortaActual = etiquetaFuel(fuel, lang, false);
  const minActual = minPorFuel[fuel];

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-label={t.fuelSelectedAria(etiquetaFuel(fuel, lang, true))}
        className="inline-flex items-center gap-1.5 rounded-2xl border border-sand-300 bg-surface px-3 py-1.5 text-xs font-semibold text-ink-900 shadow-xs transition-colors hover:border-brand-600/50 hover:bg-sand-50 sm:px-3.5 sm:text-sm"
      >
        <span className="inline-block size-2 rounded-full bg-brand-600" aria-hidden="true" />
        <span>{etiquetaCortaActual}</span>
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
          aria-label={t.fuelSelectAria}
          className="absolute right-0 top-full z-50 mt-1.5 w-60 overflow-hidden rounded-2xl border border-sand-200 bg-surface p-1.5 shadow-xl"
        >
          {FUEL_KEYS.map((key) => {
            const disp = disponibles.has(key);
            const sel = key === fuel;
            const minP = minPorFuel[key];
            return (
              <button
                key={key}
                type="button"
                role="option"
                aria-selected={sel}
                disabled={!disp}
                onClick={() => {
                  onChange(key);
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
                    {etiquetaFuel(key, lang, true)}
                    {sel && <IconCheck className="size-3.5 text-brand-600 dark:text-brand-300" />}
                  </span>
                  <span className="block text-[11px] text-ink-500">
                    {descPorFuel[key]}
                  </span>
                </span>

                <span className="tabular shrink-0 text-xs font-bold text-price-best">
                  {minP != null ? t.fromPrice(formatearPesos(minP)) : t.notAvailableShort}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
