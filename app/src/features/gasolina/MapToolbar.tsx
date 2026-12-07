import { useEffect, useState } from "preact/hooks";

import { COLOR_CATEGORIA, type Categoria } from "@/lib/precios";
import {
  IconCheck,
  IconCompare,
  IconPin,
  IconTarget,
} from "@/components/ui/icons";
import { guardarCoordsUsuario } from "@/hooks/useUbicacion";
import type { ModoOrden } from "@/features/gasolina/useGasolinaState";

const CATEGORIAS: Categoria[] = ["Barato", "Promedio", "Caro"];

interface Props {
  orden: ModoOrden;
  radioKm: 2 | 5;
  filtroCategoria: Categoria | null;
  modoFijar: boolean;
  modoComparar: boolean;
  comparadasCount: number;
  tienePunto: boolean;
  onOrdenChange: (orden: ModoOrden) => void;
  onRadioChange: (radioKm: 2 | 5) => void;
  onToggleFiltro: (c: Categoria) => void;
  onToggleFijar: () => void;
  onToggleModoComparar: () => void;
  onUbicarme: (lat: number, lng: number, esManual: boolean, zoomTs: number) => void;
  onQuitarPunto: () => void;
}

/**
 * Interactive floating overlay controls living directly over the Map:
 * - Unified ranking/proximity selector ("Más baratas" | "Cerca ≤ 2 km")
 * - "Mi GPS" (triggers immediate pan + zoom-in to level 16)
 * - Manual reference point ("Fijar punto") & Multi-station compare toggle
 * - Category filter pills
 */
export function MapToolbar({
  orden,
  radioKm,
  filtroCategoria,
  modoFijar,
  modoComparar,
  comparadasCount,
  tienePunto,
  onOrdenChange,
  onRadioChange,
  onToggleFiltro,
  onToggleFijar,
  onToggleModoComparar,
  onUbicarme,
  onQuitarPunto,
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
      setAvisoGeo("Tu navegador no soporta GPS. Usa «Fijar punto» en el mapa.");
      return;
    }
    setBuscando(true);
    setAvisoGeo(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBuscando(false);
        guardarCoordsUsuario(pos.coords.latitude, pos.coords.longitude);
        onUbicarme(pos.coords.latitude, pos.coords.longitude, false, Date.now());
      },
      () => {
        setBuscando(false);
        setAvisoGeo("Sin permiso o señal GPS. Toca «Fijar punto» y marca tu ubicación.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }

  function activarModoCerca() {
    if (tienePunto) {
      onOrdenChange("cerca");
    } else {
      onOrdenChange("cerca");
      ubicarme();
    }
  }

  const chipBase =
    "glass shrink-0 inline-flex items-center gap-1.5 rounded-full border border-sand-300/90 px-3 py-1.5 text-xs font-semibold text-ink-900 shadow-sm transition-colors hover:bg-surface";

  return (
    <div className="pointer-events-none space-y-1.5">
      {/* Row 1: Unified Mode Switcher ("Más baratas" vs "Cerca ≤ X km") + GPS Zoom + Compare */}
      <div className="no-scrollbar pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {/* Ranking / Proximity Segmented Overlay Control */}
        <div
          className="glass flex shrink-0 items-center gap-0.5 rounded-full border border-sand-300/90 p-0.5 shadow-sm"
          role="group"
          aria-label="Modo de ordenamiento en mapa y carrusel"
        >
          <button
            type="button"
            onClick={() => onOrdenChange("precio")}
            aria-pressed={orden === "precio"}
            className={[
              "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
              orden === "precio"
                ? "bg-brand-600 text-white shadow-xs"
                : "text-ink-700 hover:bg-surface/80",
            ].join(" ")}
          >
            Más baratas
          </button>
          <button
            type="button"
            onClick={activarModoCerca}
            aria-pressed={orden === "cerca"}
            className={[
              "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
              orden === "cerca"
                ? "bg-brand-600 text-white shadow-xs"
                : "text-ink-700 hover:bg-surface/80",
            ].join(" ")}
          >
            Cerca (≤{radioKm}&nbsp;km)
          </button>
        </div>

        {/* Radius toggle (2 km / 5 km) when proximity mode is active */}
        {orden === "cerca" && tienePunto && (
          <button
            type="button"
            onClick={() => onRadioChange(radioKm === 2 ? 5 : 2)}
            title="Cambiar radio de búsqueda cercana"
            className={chipBase}
          >
            Radio: {radioKm === 2 ? "2 km ▸ 5 km" : "5 km ▸ 2 km"}
          </button>
        )}

        {/* Mi GPS — centers AND zooms in to street level (zoom 16) */}
        <button
          type="button"
          className={chipBase}
          onClick={ubicarme}
          disabled={buscando}
        >
          <IconPin className="size-3.5 text-brand-600 dark:text-brand-300" />
          {buscando ? "Ubicando…" : "Mi GPS"}
        </button>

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
          {modoFijar ? "Toca el mapa" : "Fijar punto"}
        </button>

        {tienePunto && (
          <button type="button" className={chipBase} onClick={onQuitarPunto}>
            × Punto
          </button>
        )}

        {/* Multi-station Compare Mode Toggle */}
        <button
          type="button"
          onClick={onToggleModoComparar}
          aria-pressed={modoComparar || comparadasCount > 0}
          className={[
            chipBase,
            modoComparar || comparadasCount >= 2
              ? "!border-brand-600 !bg-brand-600 !text-white"
              : comparadasCount === 1
                ? "!border-brand-600 !bg-brand-50 !text-brand-700 dark:!text-brand-200"
                : "",
          ].join(" ")}
        >
          <IconCompare className="size-3.5" />
          {comparadasCount > 0 ? `Comparar (${comparadasCount})` : "Comparar"}
        </button>

        {/* Price Category Filter */}
        <div className="glass flex shrink-0 items-center gap-0.5 rounded-full border border-sand-300/90 p-0.5 shadow-sm">
          {CATEGORIAS.map((c) => {
            const activo = filtroCategoria === c;
            const opacado = filtroCategoria !== null && !activo;
            return (
              <button
                key={c}
                type="button"
                onClick={() => onToggleFiltro(c)}
                aria-pressed={activo}
                className={[
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-opacity",
                  activo ? "bg-surface text-ink-900 shadow-xs" : "text-ink-700",
                  opacado ? "opacity-45" : "",
                ].join(" ")}
              >
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ background: COLOR_CATEGORIA[c] }}
                  aria-hidden="true"
                />
                {c}
              </button>
            );
          })}
        </div>
      </div>

      {/* Helper notice when 1 station is queued for manual comparison */}
      {(modoComparar || comparadasCount === 1) && comparadasCount < 2 && (
        <p
          role="status"
          aria-live="polite"
          className="glass pointer-events-auto inline-block rounded-xl border border-brand-600/30 px-3 py-1 text-xs font-semibold text-brand-700 shadow-sm dark:text-brand-200"
        >
          {comparadasCount === 0
            ? "Modo comparar activo: toca 2 o más estaciones en el mapa o la lista."
            : "1 estación elegida · toca otra estación para abrir la comparativa."}
        </p>
      )}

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
