import { obtenerCatalogo, obtenerMeta } from "@/lib/api/catalogo";
import { useJsonQuery } from "@/hooks/useJsonQuery";

export interface CatalogoData {
  estados: Record<string, string[]>;
  generadoEn: string | null;
}

/**
 * Loads the state -> municipalities directory.
 * Automatically filters to active municipalities from `meta.json` when available,
 * falling back to full `catalogo.json` during partial/local builds.
 */
export function useCatalogo() {
  return useJsonQuery<CatalogoData>({
    key: "catalogo-con-meta",
    staleTime: 60 * 60_000,
    fetcher: async (signal) => {
      const [cat, meta] = await Promise.all([
        obtenerCatalogo(signal),
        obtenerMeta(signal),
      ]);
      const tieneActivos =
        meta?.activos && Object.keys(meta.activos).length > 0;
      return {
        estados: tieneActivos ? meta!.activos : cat.estados,
        generadoEn: meta?.generado_en ?? null,
      };
    },
  });
}
