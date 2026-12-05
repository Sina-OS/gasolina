// JSON data contracts for the Gasolina serverless PWA.

export type Fuente = "static" | "cache" | "api" | "cache_vencido";

export interface CatalogoResponse {
  // { estado_nombre: [municipio_nombre, ...] } — normalized lowercase keys.
  estados: Record<string, string[]>;
}

export interface MetaResponse {
  generado_en: string;
  total_municipios_activos: number;
  total_estaciones: number;
  permisos_sin_coordenadas?: number;
  activos: Record<string, string[]>;
}

// [estado, municipio, minLat, minLng, maxLat, maxLng, centerLat, centerLng]
export type MunicipioBboxTuple = [
  string,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
];

export interface MunicipiosBboxResponse {
  municipios: MunicipioBboxTuple[];
}

export interface EstacionGasolina {
  numero: string;
  nombre: string;
  direccion: string;
  magna: number | null;
  premium: number | null;
  diesel: number | null;
  latitud: number | null;
  longitud: number | null;
  fecha_extraccion: string;
}

export interface GasolinaResponse {
  status: string;
  fuente: Fuente;
  fecha_datos: string | null;
  estado: string;
  municipio: string;
  total: number;
  datos: EstacionGasolina[];
}

export type TipoCombustible = "magna" | "premium" | "diesel";
