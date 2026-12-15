import { useEffect, useState } from "preact/hooks";

import {
  IconCalculator,
  IconCheck,
  IconCompare,
  IconPin,
  IconTarget,
} from "@/components/ui/icons";
import { guardarCoordsUsuario } from "@/hooks/useUbicacion";

interface Props {
  radioKm: 2 | 5;
  modoFijar: boolean;
  tienePunto: boolean;
  comparadasCount: number;
  panelCompararAbierto: boolean;
  mostrarBotonComparativa: boolean;
  etiquetaTanqueMovil: string | null;
  calcMovilAbierta: boolean;
  onRadioChange: (radioKm: 2 | 5) => void;
  onToggleFijar: () => void;
  onUbicarme: (lat: number, lng: number, fitTs: number) => void;
  onQuitarPunto: () => void;
  onEnfocarMasBarata: () => void;
  onTogglePanelComparar: () => void;
  onToggleCalcMovil: () => void;
}

/**
 * Zero-scroll on-map floating controls (v1.2 Ergonomics Contract):
 * - Top-Left: Signature Emerald + Gold `★ Más barata` pill + Mobile live tank pill (`40 L · $915`)
 * - Top-Right Corner Cluster: Compact vertical FABs for GPS, Search Radius (`2/5 km`), and Reference Pin
 */
export function MapToolbar({
  radioKm,
  modoFijar,
  tienePunto,
  comparadasCount,
  panelCompararAbierto,
  mostrarBotonComparativa,
  etiquetaTanqueMovil,
  calcMovilAbierta,
  onRadioChange,
  onToggleFijar,
  onUbicarme,
  onQuitarPunto,
  onEnfocarMasBarata,
  onTogglePanelComparar,
  onToggleCalcMovil,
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
      setAvisoGeo("Sin soporte de ubicación. Usa «Fijar» tocando el mapa.");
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
        setAvisoGeo("No pudimos obtener tu ubicación. Toca «Fijar» para elegir un punto.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }

  const fabBase =
    "glass inline-flex items-center gap-1.5 rounded-full border border-sand-300/90 px-2.5 py-1.5 text-xs font-semibold text-ink-900 shadow-sm transition-colors hover:bg-surface sm:px-3";

  return (
    <div className="pointer-events-none space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        {/* TOP-LEFT CLUSTER: ★ Más barata + Mobile Live Tank Pill + Reopen Comparativa */}
        <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onEnfocarMasBarata}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-[#0b8066] px-3 py-1.5 text-xs font-bold text-white shadow-md transition-transform hover:bg-[#096b55] active:scale-95 dark:bg-[#0d9476] dark:hover:bg-[#0b7d63]"
          >
            <span className="text-star-gold" aria-hidden="true">
              ★
            </span>
            <span>Más barata</span>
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
              <IconCalculator className="size-3.5 text-brand-600 dark:text-brand-300" />
              <span className="tabular">{etiquetaTanqueMovil}</span>
            </button>
          )}

          {mostrarBotonComparativa && comparadasCount >= 2 && (
            <button
              type="button"
              onClick={onTogglePanelComparar}
              aria-pressed={panelCompararAbierto}
              className={[
                fabBase,
                panelCompararAbierto
                  ? "!border-brand-600 !bg-brand-600 !text-white"
                  : "!border-brand-600/50 !bg-brand-50 !text-brand-700 dark:!text-brand-200",
              ].join(" ")}
            >
              <IconCompare className="size-3.5" />
              <span className="tabular">Comparativa ({comparadasCount})</span>
            </button>
          )}
        </div>

        {/* TOP-RIGHT CORNER ACTION CLUSTER: Ubicación + Radius + Reference Pin */}
        <div className="pointer-events-auto flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
          <button
            type="button"
            className={fabBase}
            onClick={ubicarme}
            disabled={buscando}
            title="Centrar en mi ubicación actual"
          >
            <IconPin className="size-3.5 text-brand-600 dark:text-brand-300" />
            <span>{buscando ? "Ubicando…" : "Ubicación"}</span>
          </button>

          <div className="flex items-center gap-1">
            {tienePunto && (
              <button
                type="button"
                onClick={() => onRadioChange(radioKm === 2 ? 5 : 2)}
                title="Alternar radio de búsqueda entre 2 km y 5 km"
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
              title={tienePunto ? "Mover punto de referencia" : "Fijar punto de referencia en el mapa"}
            >
              {modoFijar ? (
                <IconCheck className="size-3.5" />
              ) : (
                <IconTarget className="size-3.5" />
              )}
              <span>
                {modoFijar ? "Toca mapa" : tienePunto ? "Mover" : "Fijar"}
              </span>
            </button>

            {tienePunto && (
              <button
                type="button"
                aria-label="Quitar punto de referencia"
                title="Quitar punto de referencia"
                className="glass grid size-7 place-items-center rounded-full border border-sand-300/90 text-xs font-bold text-ink-700 shadow-sm hover:bg-surface hover:text-ink-900"
                onClick={onQuitarPunto}
              >
                ×
              </button>
            )}
          </div>
        </div>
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
