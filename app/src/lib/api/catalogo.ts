import { fetchStaticJson } from "@/lib/api/client";
import type { CatalogoResponse } from "@/lib/types";

/** Loads static state -> municipalities index (`catalogo.json`). */
export function obtenerCatalogo(): Promise<CatalogoResponse> {
  return fetchStaticJson<CatalogoResponse>("/catalogo.json");
}
