import { fetchStaticJson } from "@/lib/api/client";
import { slugify } from "@/lib/format";
import type { GasolinaResponse } from "@/lib/types";

/** Loads static fuel price + station coordinate payload for `(estado, municipio)`. */
export function obtenerGasolina(
  estado: string,
  municipio: string,
  signal?: AbortSignal,
): Promise<GasolinaResponse> {
  const e = slugify(estado);
  const m = slugify(municipio);
  return fetchStaticJson<GasolinaResponse>(`/gasolina/${e}/${m}.json`, signal);
}
