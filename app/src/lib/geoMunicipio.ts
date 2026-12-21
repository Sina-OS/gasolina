import { distKm } from "@/lib/geo";
import type { MunicipioBboxTuple } from "@/lib/types";

const MAX_FALLBACK_KM = 50;

/**
 * Resolves a user's `(estado, municipio)` from GPS coordinates completely client-side
 * using compact municipality bounding boxes and centroids (`municipios_bbox.json`).
 *
 * Rules (v1.4):
 * 1. Match all municipalities whose bounding box contains `(lat, lng)`; if adjacent
 *    bounding boxes overlap, tie-break by shortest Haversine distance to the centroid.
 * 2. If outside all bounding boxes (e.g., open highway stretches), fall back to the
 *    nearest Mexican municipality centroid within `<= 50 km`.
 * 3. If `> 50 km` from every Mexican municipality (outside Mexico), return `null`.
 */
export function resolverMunicipioPorGps(
  lat: number,
  lng: number,
  municipios: MunicipioBboxTuple[],
  activos?: Record<string, string[]>,
): { estado: string; municipio: string } | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !municipios.length) {
    return null;
  }

  const tieneActivos = activos && Object.keys(activos).length > 0;
  const candidatos = tieneActivos
    ? municipios.filter(([est, mun]) => activos![est]?.includes(mun))
    : municipios;

  const fuente = candidatos.length > 0 ? candidatos : municipios;

  // 1. Exact bounding-box containment, tie-breaking overlapping boxes by shortest centroid distance
  let mejorEnCaja: { estado: string; municipio: string; dist: number } | null = null;
  for (const [est, mun, minLat, minLng, maxLat, maxLng, cLat, cLng] of fuente) {
    if (lat >= minLat && lat <= maxLat && lng >= minLng && lng <= maxLng) {
      const d = distKm(lat, lng, cLat, cLng);
      if (!mejorEnCaja || d < mejorEnCaja.dist) {
        mejorEnCaja = { estado: est, municipio: mun, dist: d };
      }
    }
  }
  if (mejorEnCaja) {
    return { estado: mejorEnCaja.estado, municipio: mejorEnCaja.municipio };
  }

  // 2. Fallback: closest municipality centroid within 50 km (highways & suburban borders)
  let masCercano: { estado: string; municipio: string; dist: number } | null = null;
  for (const [est, mun, , , , , cLat, cLng] of fuente) {
    const d = distKm(lat, lng, cLat, cLng);
    if (!masCercano || d < masCercano.dist) {
      masCercano = { estado: est, municipio: mun, dist: d };
    }
  }
  if (masCercano && masCercano.dist <= MAX_FALLBACK_KM) {
    return { estado: masCercano.estado, municipio: masCercano.municipio };
  }
  return null;
}
