import { useEffect, useRef } from "preact/hooks";
import { useUrlParams } from "@/hooks/useUrlParams";

const KEY = "gasolina.ubicacion";

type Clave = "estado" | "municipio";

export type Ubicacion = Partial<Record<Clave, string>> & {
  lat?: number;
  lng?: number;
  ts?: number;
};

export function leerUbicacion(): Ubicacion {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Ubicacion) : {};
  } catch {
    return {};
  }
}

function guardar(u: Ubicacion): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(u));
  } catch {
    /* storage unavailable */
  }
}

export function guardarCoordsUsuario(lat: number, lng: number): void {
  guardar({ ...leerUbicacion(), lat, lng, ts: Date.now() });
}

export function useUbicacionSync(claves: Clave[]): void {
  const [params, setParams] = useUrlParams();
  const hidratado = useRef(false);

  useEffect(() => {
    if (hidratado.current) return;
    hidratado.current = true;
    if (params.get("estado")) return;

    const u = leerUbicacion();
    if (!u.estado) return;
    const next = new URLSearchParams();
    for (const k of claves) {
      if (u[k]) next.set(k, u[k]!);
    }
    if ([...next.keys()].length) setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const previo = leerUbicacion();
    const merged: Ubicacion = { ...previo };
    for (const k of claves) {
      const v = params.get(k);
      if (v) {
        merged[k] = v;
      } else {
        delete merged[k];
      }
    }
    guardar(merged);
  }, [params, claves]);
}
