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
      setAvisoGeo("Tu navegador no soporta geolocalización. Usa «Fijar punto».");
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
        setAvisoGeo("No se pudo obtener tu GPS. Usa «Fijar punto» en el mapa.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  const btn =
    "rounded-full border border-sand-300 bg-surface px-3 py-1.5 text-sm font-medium text-ink-700 hover:bg-sand-100";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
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
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-opacity",
                  activo ? "bg-sand-100 text-ink-900" : "text-ink-700",
                  opacado ? "opacity-40" : "",
                ].join(" ")}
              >
                <span
                  className="inline-block size-2.5 rounded-full"
                  style={{ background: COLOR_CATEGORIA[c] }}
                  aria-hidden="true"
                />
                {c}
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`${btn} inline-flex items-center gap-1.5`}
            onClick={ubicarme}
            disabled={buscando}
          >
            <IconPin />
            {buscando ? "Buscando…" : "Mi ubicación"}
          </button>
          <button
            type="button"
            className={[
              btn,
              "inline-flex items-center gap-1.5",
              modoFijar ? "!border-brand-600 !bg-brand-600 !text-white" : "",
            ].join(" ")}
            onClick={onToggleFijar}
            aria-pressed={modoFijar}
          >
            {modoFijar ? <IconCheck /> : <IconTarget />}
            {modoFijar ? "Haz clic en el mapa" : "Fijar punto"}
          </button>
          {tienePunto && (
            <button type="button" className={btn} onClick={onQuitarPunto}>
              Quitar punto
            </button>
          )}
        </div>
      </div>

      {avisoGeo && (
        <p role="status" className="rounded-xl bg-sand-100 px-3 py-1.5 text-xs text-ink-700">
          {avisoGeo}
        </p>
      )}
    </div>
  );
}
