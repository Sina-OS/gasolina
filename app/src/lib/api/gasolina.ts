import { fetchStaticJson } from "@/lib/api/client";
import type { GasolinaResponse } from "@/lib/types";

/** Loads static fuel price + station coordinate payload for `(estado, municipio)`. */
export function obtenerGasolina(
  estado: string,
  municipio: string,
): Promise<GasolinaResponse> {
  const e = encodeURIComponent(estado.trim().toLowerCase());
  const m = encodeURIComponent(municipio.trim().toLowerCase());
  return fetchStaticJson<GasolinaResponse>(`/gasolina/${e}/${m}.json`);
}
