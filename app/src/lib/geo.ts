// Distancia haversine en km entre dos puntos.
export function distKm(la1: number, lo1: number, la2: number, lo2: number): number {
  const R = 6371;
  const dLa = ((la2 - la1) * Math.PI) / 180;
  const dLo = ((lo2 - lo1) * Math.PI) / 180;
  const a =
    Math.sin(dLa / 2) ** 2 +
    Math.cos((la1 * Math.PI) / 180) *
      Math.cos((la2 * Math.PI) / 180) *
      Math.sin(dLo / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** URL de "Cómo llegar" en Google Maps hacia un destino. */
export function urlComoLlegar(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export interface RutaApp {
  id: "google" | "waze" | "apple";
  label: string;
  shortLabel: string;
  href: string;
}

/** Universal navigation links for Google Maps, Waze, and Apple Maps. */
export function urlsNavegacion(lat: number, lng: number, nombre?: string): RutaApp[] {
  const qName = nombre ? `&q=${encodeURIComponent(nombre)}` : "";
  return [
    {
      id: "google",
      label: "Google Maps",
      shortLabel: "Google",
      href: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    },
    {
      id: "waze",
      label: "Waze",
      shortLabel: "Waze",
      href: `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`,
    },
    {
      id: "apple",
      label: "Apple Maps",
      shortLabel: "Apple",
      href: `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=d${qName}`,
    },
  ];
}
