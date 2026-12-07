import { useEffect, useRef } from "preact/hooks";
import { useUrlParams } from "@/hooks/useUrlParams";

const KEY = "gasolina.ubicacion";
const KEY_RECIENTES = "gasolina.recientes";
const MAX_RECIENTES = 5;

type Clave = "estado" | "municipio";

export interface UbicacionReciente {
  estado: string;
  municipio: string;
}

export function leerRecientes(): UbicacionReciente[] {
  try {
    const raw = localStorage.getItem(KEY_RECIENTES);
    const parsed = raw ? (JSON.parse(raw) as UbicacionReciente[]) : [];
    return Array.isArray(parsed)
      ? parsed.filter((r) => r && typeof r.estado === "string" && typeof r.municipio === "string")
      : [];
  } catch {
    return [];
  }
}

export function guardarReciente(estado: string, municipio: string): UbicacionReciente[] {
  const est = estado.trim().toLowerCase();
  const mun = municipio.trim().toLowerCase();
  if (!est || !mun) return leerRecientes();
  const actuales = leerRecientes().filter(
    (r) => !(r.estado === est && r.municipio === mun),
  );
  const siguientes = [{ estado: est, municipio: mun }, ...actuales].slice(0, MAX_RECIENTES);
  try {
    localStorage.setItem(KEY_RECIENTES, JSON.stringify(siguientes));
  } catch {
    /* storage unavailable */
  }
  return siguientes;
}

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
