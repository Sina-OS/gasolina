const mxn = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 2,
});

const fechaLarga = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const PARTICULAS_MINUSCULAS = new Set([
  "de",
  "del",
  "la",
  "las",
  "el",
  "los",
  "y",
  "e",
  "en",
  "a",
]);

export function formatearPesos(valor: number | null | undefined): string {
  if (valor == null || Number.isNaN(valor)) return "—";
  return mxn.format(valor);
}

export function formatearFecha(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return fechaLarga.format(d);
}

/** Strips diacritics and lowercases for accent-insensitive search matching. */
export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Deterministic URL-safe ASCII slug matching Python `gasolina.scraping.cre_gasolina.slugify`. */
export function slugify(texto: string): string {
  return normalizarBusqueda(texto)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Title-cases Mexican state/municipality names while keeping Spanish prepositions lowercase. */
export function capitalizar(texto: string): string {
  const limpio = texto.trim();
  if (!limpio) return "";
  return limpio
    .toLowerCase()
    .split(/\s+/)
    .map((palabra, idx) => {
      if (idx > 0 && PARTICULAS_MINUSCULAS.has(palabra)) {
        return palabra;
      }
      return palabra.replace(/^\p{L}/u, (c) => c.toUpperCase());
    })
    .join(" ");
}
