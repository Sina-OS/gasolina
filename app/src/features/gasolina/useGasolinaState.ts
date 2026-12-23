import { useReducer } from "preact/hooks";

import type { TipoCombustible } from "@/lib/types";

export interface PuntoUsuario {
  lat: number;
  lng: number;
  manual: boolean;
  /** Timestamp that triggers balanced `fitBounds` around the active search radius. */
  fitTs?: number;
}

export interface CalcState {
  tipo: "litros" | "pesos";
  monto: number;
}

export interface PreviewMapa {
  numero: string;
  ts: number;
}

export interface GasolinaState {
  fuel: TipoCombustible;
  radioKm: 2 | 5;
  /** Focused station driving the floating card & FuelCalculator (100% decoupled from `comparadas`). */
  seleccionadoNumero: string | null;
  /** Non-destructive map pan/highlight target (e.g. previewing `★ La más barata` from FuelCalculator). */
  previewMapa: PreviewMapa | null;
  /** True after clicking empty map background: collapses open price capsules to simple dots. */
  etiquetasColapsadas: boolean;
  /** Manually added stations for comparison (capped at 4, inside or outside search radius). */
  comparadas: string[];
  /** Armed when waiting for the next map pin tap (`1/4` -> `2/4`, or after `+ Agregar otra`). */
  comparandoEncadenado: boolean;
  /** Controls visibility of `ComparisonPanel` without hijacking map clicks. */
  panelCompararAbierto: boolean;
  punto: PuntoUsuario | null;
  modoFijar: boolean;
  calc: CalcState;
}

export const MAX_COMPARADAS = 4;
export const DEFAULT_CALC_LITROS = 40;
export const DEFAULT_CALC_PESOS = 500;
export const MAX_CALC_LITROS = 1000;
export const MAX_CALC_PESOS = 25000;

export function acotarMontoCalc(tipo: "litros" | "pesos", raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  const max = tipo === "litros" ? MAX_CALC_LITROS : MAX_CALC_PESOS;
  return Math.min(max, Math.round(raw * 100) / 100);
}

export const estadoInicial: GasolinaState = {
  fuel: "magna",
  radioKm: 2,
  seleccionadoNumero: null,
  previewMapa: null,
  etiquetasColapsadas: false,
  comparadas: [],
  comparandoEncadenado: false,
  panelCompararAbierto: false,
  punto: null,
  modoFijar: false,
  calc: { tipo: "litros", monto: 0 },
};

export type Accion =
  | { type: "SET_FUEL"; fuel: TipoCombustible }
  | { type: "SET_RADIO"; radioKm: 2 | 5 }
  | { type: "SELECT"; numero: string; esMovil?: boolean }
  | { type: "FOCUS_DESDE_COMPARATIVA"; numero: string; esMovil: boolean }
  | { type: "PREVIEW_MAPA"; numero: string }
  | { type: "DESELECT" }
  | { type: "EMPTY_MAP_CLICK" }
  | { type: "WAKE_LABELS" }
  | { type: "TOGGLE_COMPARAR"; numero: string }
  | { type: "ARMAR_AGREGAR_OTRA"; esMovil: boolean }
  | { type: "CANCELAR_ENCADENADO" }
  | { type: "SET_PANEL_COMPARAR"; abierto: boolean }
  | { type: "CLEAR_COMPARAR" }
  | { type: "SET_PUNTO"; punto: PuntoUsuario }
  | { type: "CLEAR_PUNTO" }
  | { type: "TOGGLE_MODO_FIJAR" }
  | { type: "SET_CALC_TIPO"; tipo: "litros" | "pesos" }
  | { type: "SET_CALC_MONTO"; monto: number }
  | { type: "CHANGE_MUNICIPIO" };

function reducer(state: GasolinaState, a: Accion): GasolinaState {
  switch (a.type) {
    case "SET_FUEL":
      // Preserves `comparadas` & `panelCompararAbierto` so unavailable-fuel stations stay visible as "No vende X"
      return {
        ...state,
        fuel: a.fuel,
        seleccionadoNumero: null,
        previewMapa: null,
        comparandoEncadenado: false,
        etiquetasColapsadas: false,
      };
    case "SET_RADIO":
      return {
        ...state,
        radioKm: a.radioKm,
        etiquetasColapsadas: false,
        punto: state.punto ? { ...state.punto, fitTs: Date.now() } : null,
      };
    case "SELECT": {
      if (state.comparandoEncadenado) {
        if (state.comparadas.includes(a.numero)) {
          if (state.comparadas.length >= 2) {
            return {
              ...state,
              comparandoEncadenado: false,
              panelCompararAbierto: true,
              seleccionadoNumero: null,
              previewMapa: null,
              etiquetasColapsadas: false,
            };
          }
          return {
            ...state,
            previewMapa: { numero: a.numero, ts: Date.now() },
            etiquetasColapsadas: false,
          };
        }
        if (state.comparadas.length >= MAX_COMPARADAS) {
          return {
            ...state,
            comparandoEncadenado: false,
            panelCompararAbierto: true,
          };
        }
        const nuevas = [...state.comparadas, a.numero];
        const listoParaPanel = nuevas.length >= 2;
        return {
          ...state,
          comparadas: nuevas,
          // Smart auto-disarm once 2/4 (or 3/4, 4/4) is picked
          comparandoEncadenado: !listoParaPanel,
          panelCompararAbierto: listoParaPanel,
          seleccionadoNumero: null,
          previewMapa: null,
          etiquetasColapsadas: false,
        };
      }

      return {
        ...state,
        seleccionadoNumero: a.numero,
        previewMapa: { numero: a.numero, ts: Date.now() },
        etiquetasColapsadas: false,
        // On mobile, tapping a map pin minimizes ComparisonPanel beneath StationDetail
        panelCompararAbierto: a.esMovil ? false : state.panelCompararAbierto,
      };
    }
    case "FOCUS_DESDE_COMPARATIVA":
      return {
        ...state,
        seleccionadoNumero: a.numero,
        previewMapa: { numero: a.numero, ts: Date.now() },
        comparandoEncadenado: false,
        etiquetasColapsadas: false,
        // Mobile minimizes ComparisonPanel into the docked bar beneath StationDetail; Web keeps right sidebar open
        panelCompararAbierto: a.esMovil ? false : state.panelCompararAbierto,
      };
    case "PREVIEW_MAPA":
      // Non-destructive pan/highlight: never overwrites `seleccionadoNumero`
      return {
        ...state,
        previewMapa: { numero: a.numero, ts: Date.now() },
        etiquetasColapsadas: false,
      };
    case "DESELECT":
      return {
        ...state,
        seleccionadoNumero: null,
        previewMapa: null,
      };
    case "EMPTY_MAP_CLICK":
      // Visual soft reset: closes floating card, cancels armed chaining & collapses price labels, preserving `comparadas`
      return {
        ...state,
        seleccionadoNumero: null,
        previewMapa: null,
        comparandoEncadenado: false,
        etiquetasColapsadas: true,
      };
    case "WAKE_LABELS":
      return state.etiquetasColapsadas
        ? { ...state, etiquetasColapsadas: false }
        : state;
    case "TOGGLE_COMPARAR": {
      const existe = state.comparadas.includes(a.numero);
      if (existe) {
        const nuevas = state.comparadas.filter((x) => x !== a.numero);
        return {
          ...state,
          comparadas: nuevas,
          comparandoEncadenado: false,
          panelCompararAbierto:
            nuevas.length === 0 ? false : state.panelCompararAbierto,
        };
      }
      if (state.comparadas.length >= MAX_COMPARADAS) {
        return state;
      }
      const nuevas = [...state.comparadas, a.numero];
      if (nuevas.length === 1) {
        // 1/4 picked -> arm chained mode & clear floating card so map is free for pin 2/4
        return {
          ...state,
          comparadas: nuevas,
          comparandoEncadenado: true,
          panelCompararAbierto: false,
          seleccionadoNumero: null,
          previewMapa: null,
        };
      }
      // 2/4..4/4 picked via card button -> auto-open ComparisonPanel & auto-disarm
      return {
        ...state,
        comparadas: nuevas,
        comparandoEncadenado: false,
        panelCompararAbierto: true,
        seleccionadoNumero: null,
        previewMapa: null,
      };
    }
    case "ARMAR_AGREGAR_OTRA":
      if (state.comparadas.length >= MAX_COMPARADAS) return state;
      return {
        ...state,
        comparandoEncadenado: true,
        panelCompararAbierto: a.esMovil ? false : state.panelCompararAbierto,
        seleccionadoNumero: null,
        previewMapa: null,
        etiquetasColapsadas: false,
      };
    case "CANCELAR_ENCADENADO":
      if (state.comparadas.length < 2) {
        return {
          ...state,
          comparadas: [],
          comparandoEncadenado: false,
          panelCompararAbierto: false,
        };
      }
      return {
        ...state,
        comparandoEncadenado: false,
        panelCompararAbierto: true,
      };
    case "SET_PANEL_COMPARAR":
      return {
        ...state,
        comparandoEncadenado: false,
        panelCompararAbierto: a.abierto && state.comparadas.length > 0,
      };
    case "CLEAR_COMPARAR":
      return {
        ...state,
        comparadas: [],
        comparandoEncadenado: false,
        panelCompararAbierto: false,
      };
    case "SET_PUNTO":
      return {
        ...state,
        punto: a.punto,
        modoFijar: false,
        etiquetasColapsadas: false,
      };
    case "CLEAR_PUNTO":
      return {
        ...state,
        punto: null,
        modoFijar: false,
      };
    case "TOGGLE_MODO_FIJAR":
      return {
        ...state,
        modoFijar: !state.modoFijar,
      };
    case "SET_CALC_TIPO":
      return {
        ...state,
        calc: { tipo: a.tipo, monto: 0 },
      };
    case "SET_CALC_MONTO":
      return {
        ...state,
        calc: { ...state.calc, monto: acotarMontoCalc(state.calc.tipo, a.monto) },
      };
    case "CHANGE_MUNICIPIO": {
      const gpsActivo = state.punto && !state.punto.manual ? state.punto : null;
      return {
        ...state,
        seleccionadoNumero: null,
        previewMapa: null,
        etiquetasColapsadas: false,
        comparadas: [],
        comparandoEncadenado: false,
        panelCompararAbierto: false,
        modoFijar: false,
        punto: gpsActivo,
      };
    }
    default:
      return state;
  }
}

export function useGasolinaState() {
  return useReducer(reducer, estadoInicial);
}
