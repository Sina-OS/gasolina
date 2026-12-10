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

export interface GasolinaState {
  fuel: TipoCombustible;
  radioKm: 2 | 5;
  /** Focused station driving the floating card & FuelCalculator (100% decoupled from `comparadas`). */
  seleccionadoNumero: string | null;
  /** True after clicking empty map background: collapses open price capsules to simple dots. */
  etiquetasColapsadas: boolean;
  /** Manually added stations for comparison (inside or outside search radius). */
  comparadas: string[];
  /** Controls visibility of `ComparisonPanel` without hijacking map clicks. */
  panelCompararAbierto: boolean;
  punto: PuntoUsuario | null;
  modoFijar: boolean;
  calc: CalcState;
}

export const estadoInicial: GasolinaState = {
  fuel: "magna",
  radioKm: 2,
  seleccionadoNumero: null,
  etiquetasColapsadas: false,
  comparadas: [],
  panelCompararAbierto: false,
  punto: null,
  modoFijar: false,
  calc: { tipo: "litros", monto: 40 },
};

const MAX_COMPARADAS = 6;

export type Accion =
  | { type: "SET_FUEL"; fuel: TipoCombustible }
  | { type: "SET_RADIO"; radioKm: 2 | 5 }
  | { type: "SELECT"; numero: string }
  | { type: "DESELECT" }
  | { type: "EMPTY_MAP_CLICK" }
  | { type: "WAKE_LABELS" }
  | { type: "TOGGLE_COMPARAR"; numero: string }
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
      return {
        ...state,
        fuel: a.fuel,
        seleccionadoNumero: null,
        etiquetasColapsadas: false,
      };
    case "SET_RADIO":
      return {
        ...state,
        radioKm: a.radioKm,
        etiquetasColapsadas: false,
        punto: state.punto ? { ...state.punto, fitTs: Date.now() } : null,
      };
    case "SELECT":
      return {
        ...state,
        seleccionadoNumero: a.numero,
        etiquetasColapsadas: false,
      };
    case "DESELECT":
      return {
        ...state,
        seleccionadoNumero: null,
      };
    case "EMPTY_MAP_CLICK":
      // Visual soft reset: closes floating card & collapses price labels, preserving `comparadas`
      return {
        ...state,
        seleccionadoNumero: null,
        etiquetasColapsadas: true,
      };
    case "WAKE_LABELS":
      return state.etiquetasColapsadas
        ? { ...state, etiquetasColapsadas: false }
        : state;
    case "TOGGLE_COMPARAR": {
      const existe = state.comparadas.includes(a.numero);
      const nuevas = existe
        ? state.comparadas.filter((x) => x !== a.numero)
        : [...state.comparadas, a.numero].slice(-MAX_COMPARADAS);
      return {
        ...state,
        comparadas: nuevas,
        panelCompararAbierto:
          nuevas.length === 0 ? false : state.panelCompararAbierto,
      };
    }
    case "SET_PANEL_COMPARAR":
      return {
        ...state,
        panelCompararAbierto: a.abierto && state.comparadas.length > 0,
      };
    case "CLEAR_COMPARAR":
      return {
        ...state,
        comparadas: [],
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
        calc: { tipo: a.tipo, monto: a.tipo === "litros" ? 40 : 500 },
      };
    case "SET_CALC_MONTO":
      return {
        ...state,
        calc: { ...state.calc, monto: a.monto },
      };
    case "CHANGE_MUNICIPIO": {
      const gpsActivo = state.punto && !state.punto.manual ? state.punto : null;
      return {
        ...state,
        seleccionadoNumero: null,
        etiquetasColapsadas: false,
        comparadas: [],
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
