import { distKm } from "@/lib/geo";
import type { MunicipioBboxTuple } from "@/lib/types";

const PAD_DEG = 0.03; // ~3.3 km bounding-box margin for suburban border stations
const MAX_FALLBACK_KM = 65;

/**
 * Resolves a user's `(estado, municipio)` from GPS coordinates completely client-side
 * using compact municipality bounding boxes and centroids (`municipios_bbox.json`).
 */
export function resolverMunicipioPorGps(
  lat: number,
  lng: number,
  municipios: MunicipioBboxTuple[],
  activos?: Record<string, string[]>,
): { estado: string; municipio: string } | null {
  if (!municipios.length) return null;

  const tieneActivos = activos && Object.keys(activos).length > 0;
  const candidatos = tieneActivos
    ? municipios.filter(([est, mun]) => activos![est]?.includes(mun))
    : municipios;

  const fuente = candidatos.length > 0 ? candidatos : municipios;

  // 1. Prefer municipalities whose padded station bounding box contains (lat, lng)
  let mejorEnCaja: { estado: string; municipio: string; dist: number } | null = null;
  for (const [est, mun, minLat, minLng, maxLat, maxLng, cLat, cLng] of fuente) {
    if (
      lat >= minLat - PAD_DEG &&
      lat <= maxLat + PAD_DEG &&
      lng >= minLng - PAD_DEG &&
      lng <= maxLng + PAD_DEG
    ) {
      const d = distKm(lat, lng, cLat, cLng);
      if (!mejorEnCaja || d < mejorEnCaja.dist) {
        mejorEnCaja = { estado: est, municipio: mun, dist: d };
      }
    }
  }
  if (mejorEnCaja) {
    return { estado: mejorEnCaja.estado, municipio: mejorEnCaja.municipio };
  }

  // 2. Fallback: closest municipality centroid within MAX_FALLBACK_KM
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
