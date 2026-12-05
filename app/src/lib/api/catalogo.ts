import { fetchStaticJson } from "@/lib/api/client";
import type {
  CatalogoResponse,
  MetaResponse,
  MunicipiosBboxResponse,
} from "@/lib/types";

/** Loads static state -> municipalities index (`catalogo.json`). */
export function obtenerCatalogo(signal?: AbortSignal): Promise<CatalogoResponse> {
  return fetchStaticJson<CatalogoResponse>("/catalogo.json", signal);
}

/** Loads active municipality manifest (`meta.json`), returning null if absent. */
export async function obtenerMeta(signal?: AbortSignal): Promise<MetaResponse | null> {
  try {
    return await fetchStaticJson<MetaResponse>("/meta.json", signal);
  } catch {
    return null;
  }
}

/** Loads compact municipality bounding boxes (`municipios_bbox.json`) for GPS lookup. */
export function obtenerMunicipiosBbox(
  signal?: AbortSignal,
): Promise<MunicipiosBboxResponse> {
  return fetchStaticJson<MunicipiosBboxResponse>("/municipios_bbox.json", signal);
}
