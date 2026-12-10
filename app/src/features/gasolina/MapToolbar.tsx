import { useEffect, useState } from "preact/hooks";

import {
  IconCheck,
  IconCompare,
  IconPin,
  IconTarget,
} from "@/components/ui/icons";
import { guardarCoordsUsuario } from "@/hooks/useUbicacion";
import type { TipoCombustible } from "@/lib/types";

const FUELS: { key: TipoCombustible; label: string }[] = [
  { key: "magna", label: "Magna" },
  { key: "premium", label: "Premium" },
  { key: "diesel", label: "Diésel" },
];

interface Props {
  fuel: TipoCombustible;
  disponibles: Set<TipoCombustible>;
  minPorFuel: Partial<Record<TipoCombustible, number>>;
  radioKm: 2 | 5;
  modoFijar: boolean;
  tienePunto: boolean;
  comparadasCount: number;
  panelCompararAbierto: boolean;
  onFuelChange: (fuel: TipoCombustible) => void;
  onRadioChange: (radioKm: 2 | 5) => void;
  onToggleFijar: () => void;
  onUbicarme: (lat: number, lng: number, fitTs: number) => void;
  onQuitarPunto: () => void;
  onEnfocarMasBarata: () => void;
  onTogglePanelComparar: () => void;
}

/**
 * Slimmed floating map controls:
 * 1. Fuel selector (Magna / Premium / Diésel)
 * 2. Location / GPS + Search Radius (2 km / 5 km) + 1-tap reference pin move
 * 3. Discrete quick button to focus "★ Más barata" within active radius
 * 4. Floating "Comparar (N)" toggle badge when stations are queued for comparison
 */
export function MapToolbar({
  fuel,
  disponibles,
  minPorFuel,
  radioKm,
  modoFijar,
  tienePunto,
  comparadasCount,
  panelCompararAbierto,
  onFuelChange,
  onRadioChange,
  onToggleFijar,
  onUbicarme,
  onQuitarPunto,
  onEnfocarMasBarata,
  onTogglePanelComparar,
}: Props) {
  const [buscando, setBuscando] = useState(false);
  const [avisoGeo, setAvisoGeo] = useState<string | null>(null);

  useEffect(() => {
    if (!avisoGeo) return;
    const t = window.setTimeout(() => setAvisoGeo(null), 5000);
    return () => window.clearTimeout(t);
  }, [avisoGeo]);

  function ubicarme() {
    if (!navigator.geolocation) {
      setAvisoGeo("Sin soporte GPS. Usa «Fijar punto» tocando el mapa.");
      return;
    }
    setBuscando(true);
    setAvisoGeo(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBuscando(false);
        guardarCoordsUsuario(pos.coords.latitude, pos.coords.longitude);
        onUbicarme(pos.coords.latitude, pos.coords.longitude, Date.now());
      },
      () => {
        setBuscando(false);
        setAvisoGeo("Sin señal GPS. Toca «Fijar punto» para elegir tu referencia.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }

  const chipBase =
    "glass shrink-0 inline-flex items-center gap-1.5 rounded-full border border-sand-300/90 px-3 py-1.5 text-xs font-semibold text-ink-900 shadow-sm transition-colors hover:bg-surface";

  return (
    <div className="pointer-events-none space-y-1.5">
      <div className="no-scrollbar pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {/* 1. Fuel Selector */}
        <div
          className="glass flex shrink-0 items-center gap-0.5 rounded-full border border-sand-300/90 p-0.5 shadow-sm"
          role="group"
          aria-label="Tipo de combustible"
        >
          {FUELS.map((f) => {
            const disp = disponibles.has(f.key);
            const activo = fuel === f.key;
            const minP = minPorFuel[f.key];
            return (
              <button
                key={f.key}
                type="button"
                disabled={!disp}
                aria-pressed={activo}
                onClick={() => onFuelChange(f.key)}
                className={[
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors sm:px-3",
                  "disabled:cursor-not-allowed disabled:opacity-35",
                  activo
                    ? "bg-brand-600 text-white shadow-xs"
                    : "text-ink-700 hover:bg-surface/80",
                ].join(" ")}
              >
                <span>{f.label}</span>
                {minP != null && (
                  <span
                    className={[
                      "tabular hidden text-[11px] sm:inline",
                      activo ? "text-white/90" : "text-price-low",
                    ].join(" ")}
                  >
                    ${minP.toFixed(2)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 2. GPS + Reference Pin + Radius */}
        <button
          type="button"
          className={chipBase}
          onClick={ubicarme}
          disabled={buscando}
        >
          <IconPin className="size-3.5 text-brand-600 dark:text-brand-300" />
          {buscando ? "Ubicando…" : "Mi GPS"}
        </button>

        {tienePunto && (
          <button
            type="button"
            onClick={() => onRadioChange(radioKm === 2 ? 5 : 2)}
            title="Alternar radio de búsqueda entre 2 km y 5 km"
            className={chipBase}
          >
            Radio {radioKm}&nbsp;km
          </button>
        )}

        <button
          type="button"
          className={[
            chipBase,
            modoFijar ? "!border-brand-600 !bg-brand-600 !text-white" : "",
          ].join(" ")}
          onClick={onToggleFijar}
          aria-pressed={modoFijar}
        >
          {modoFijar ? <IconCheck className="size-3.5" /> : <IconTarget className="size-3.5" />}
          {modoFijar ? "Toca el mapa" : tienePunto ? "Mover punto" : "Fijar punto"}
        </button>

        {tienePunto && (
          <button
            type="button"
            aria-label="Quitar punto de referencia"
            title="Quitar punto de referencia"
            className={chipBase}
            onClick={onQuitarPunto}
          >
            ×
          </button>
        )}

        {/* 3. Discrete quick-focus for cheapest station in radius / municipality */}
        <button
          type="button"
          onClick={onEnfocarMasBarata}
          className={`${chipBase} !text-price-low`}
        >
          ★ Más barata
        </button>

        {/* 4. Floating Compare Counter Button (opens/closes ComparisonPanel) */}
        {comparadasCount > 0 && (
          <button
            type="button"
            onClick={onTogglePanelComparar}
            aria-pressed={panelCompararAbierto}
            className={[
              chipBase,
              panelCompararAbierto
                ? "!border-brand-600 !bg-brand-600 !text-white"
                : "!border-brand-600/50 !bg-brand-50 !text-brand-700 dark:!text-brand-200",
            ].join(" ")}
          >
            <IconCompare className="size-3.5" />
            Comparar ({comparadasCount})
          </button>
        )}
      </div>

      {avisoGeo && (
        <p
          role="status"
          aria-live="polite"
          className="glass pointer-events-auto inline-block rounded-xl border border-sand-200 px-3 py-1.5 text-xs font-medium text-ink-900 shadow-sm"
        >
          {avisoGeo}
        </p>
      )}
    </div>
  );
}
