const mxn = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 2,
});

const fechaLargaEs = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const fechaLargaEn = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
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

export function formatearFecha(
  iso: string | null | undefined,
  lang: "es" | "en" = "es",
): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return (lang === "en" ? fechaLargaEn : fechaLargaEs).format(d);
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

const SUFIJOS_FISCALES_RE =
  /[\s,;-]*(?:S\.?\s*A\.?\s*P\.?\s*I\.?\s*DE\s*C\.?\s*V\.?|S\.?\s*A\.?\s*DE\s*C\.?\s*V\.?|S\.?\s*DE\s*R\.?\s*L\.?(?:\s*DE\s*C\.?\s*V\.?)?|S\.?\s*E\s*N\s*C\.?(?:\s*POR\s*A\.?)?|S\.?\s*A\.?|S\.?\s*C\.?)[\s.]*$/i;

const SIGLAS_MAYUSCULAS = new Set([
  "pemex",
  "bp",
  "oxxo",
  "shell",
  "mobil",
  "arco",
  "g500",
  "total",
  "chevron",
  "texaco",
  "repsol",
  "valero",
  "gulf",
  "kpetrom",
  "redco",
  "windstar",
  "orsan",
  "hidrosina",
  "rendichicas",
  "vip",
  "gp",
  "z3",
  "cf",
  "ii",
  "iii",
  "iv",
]);

/**
 * Presentation-only station name cleaner: strips ALL-CAPS CNE corporate legalese
 * (`S.A. DE C.V.`, `S. DE R.L. DE C.V.`) and applies Spanish title-casing while
 * preserving brand acronyms (`PEMEX`, `BP`, `OXXO`, `Z3`, etc.).
 */
export function formatearNombreEstacion(raw: string | null | undefined, fallback = "Estación"): string {
  if (!raw) return fallback;
  let limpio = raw.trim().replace(SUFIJOS_FISCALES_RE, "").replace(/[,;.\-\s]+$/, "").trim();
  if (!limpio) limpio = raw.trim();

  return limpio
    .toLowerCase()
    .split(/\s+/)
    .map((palabra, idx) => {
      const alfanum = palabra.replace(/[^\p{L}\p{N}]/gu, "");
      if (SIGLAS_MAYUSCULAS.has(alfanum)) {
        return palabra.toUpperCase();
      }
      if (idx > 0 && PARTICULAS_MINUSCULAS.has(palabra)) {
        return palabra;
      }
      return palabra.replace(/^\p{L}/u, (c) => c.toUpperCase());
    })
    .join(" ");
}
