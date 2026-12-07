import { useEffect, useState } from "preact/hooks";

import { COLOR_CATEGORIA, type Categoria } from "@/lib/precios";
import { IconCheck, IconPin, IconTarget } from "@/components/ui/icons";
import { guardarCoordsUsuario } from "@/hooks/useUbicacion";

const CATEGORIAS: Categoria[] = ["Barato", "Promedio", "Caro"];

interface Props {
  filtroCategoria: Categoria | null;
  onToggleFiltro: (c: Categoria) => void;
  modoFijar: boolean;
  tienePunto: boolean;
  onToggleFijar: () => void;
  onUbicarme: (lat: number, lng: number, esManual: boolean) => void;
  onQuitarPunto: () => void;
}

/**
 * Floating single-row tactile toolbar over the top of the map.
 * Horizontally scrollable (`no-scrollbar`) on narrow phones so it never wraps into tall stacks.
 */
export function MapToolbar({
  filtroCategoria,
  onToggleFiltro,
  modoFijar,
  tienePunto,
  onToggleFijar,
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
      setAvisoGeo("Tu navegador no soporta GPS. Usa «Fijar punto».");
      return;
    }
    setBuscando(true);
    setAvisoGeo(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBuscando(false);
        guardarCoordsUsuario(pos.coords.latitude, pos.coords.longitude);
        onUbicarme(pos.coords.latitude, pos.coords.longitude, false);
      },
      () => {
        setBuscando(false);
        setAvisoGeo("Sin señal GPS. Usa «Fijar punto» tocando el mapa.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  const chipBase =
    "glass shrink-0 inline-flex items-center gap-1.5 rounded-full border border-sand-300/90 px-3 py-1.5 text-xs font-semibold text-ink-900 shadow-sm transition-colors hover:bg-surface";

  return (
    <div className="pointer-events-none space-y-1.5">
      <div className="no-scrollbar pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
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
            Quitar punto
          </button>
        )}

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
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-all",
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
