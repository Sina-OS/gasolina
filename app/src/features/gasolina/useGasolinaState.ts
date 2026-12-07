import { useReducer } from "preact/hooks";

import type { Categoria } from "@/lib/precios";
import type { TipoCombustible } from "@/lib/types";

export interface PuntoUsuario {
  lat: number;
  lng: number;
  manual: boolean;
  /** Timestamp that triggers an explicit zoom-in (level 16) on the map. */
  zoomTs?: number;
}

export interface CalcState {
  tipo: "litros" | "pesos";
  monto: number;
}

export type ModoOrden = "precio" | "cerca";

export interface GasolinaState {
  fuel: TipoCombustible;
  orden: ModoOrden;
  radioKm: 2 | 5;
  filtroCategoria: Categoria | null;
  seleccionadoNumero: string | null;
  comparadas: string[];
  modoComparar: boolean;
  baseNumero: string | null;
  punto: PuntoUsuario | null;
  modoFijar: boolean;
  calc: CalcState;
}

export const estadoInicial: GasolinaState = {
  fuel: "magna",
  orden: "precio",
  radioKm: 2,
  filtroCategoria: null,
  seleccionadoNumero: null,
  comparadas: [],
  modoComparar: false,
  baseNumero: null,
  punto: null,
  modoFijar: false,
  calc: { tipo: "litros", monto: 40 },
};

const MAX_COMPARADAS = 4;

export type Accion =
  | { type: "SET_FUEL"; fuel: TipoCombustible }
  | { type: "SET_ORDEN"; orden: ModoOrden }
  | { type: "SET_RADIO"; radioKm: 2 | 5 }
  | { type: "TOGGLE_FILTRO"; categoria: Categoria }
  | { type: "SELECT"; numero: string }
  | { type: "DESELECT" }
  | { type: "TOGGLE_COMPARAR"; numero: string }
  | { type: "TOGGLE_MODO_COMPARAR" }
  | { type: "CLEAR_COMPARAR" }
  | { type: "SET_PUNTO"; punto: PuntoUsuario; activarCerca?: boolean }
  | { type: "CLEAR_PUNTO" }
  | { type: "TOGGLE_MODO_FIJAR" }
  | { type: "SET_BASE"; numero: string }
  | { type: "RESET_BASE" }
  | { type: "SET_CALC_TIPO"; tipo: "litros" | "pesos" }
  | { type: "SET_CALC_MONTO"; monto: number }
  | { type: "CHANGE_MUNICIPIO" }
  | { type: "RESET" };

function reducer(state: GasolinaState, a: Accion): GasolinaState {
  switch (a.type) {
    case "SET_FUEL":
      return {
        ...state,
        fuel: a.fuel,
        seleccionadoNumero: null,
        baseNumero: null,
      };
    case "SET_ORDEN":
      return { ...state, orden: a.orden };
    case "SET_RADIO":
      return { ...state, radioKm: a.radioKm };
    case "TOGGLE_FILTRO":
      return {
        ...state,
        filtroCategoria: state.filtroCategoria === a.categoria ? null : a.categoria,
      };
    case "SELECT": {
      // If user is in multi-compare mode (or picked 1 station waiting for a 2nd), map/card clicks build comparison
      if (state.modoComparar || state.comparadas.length === 1) {
        const existe = state.comparadas.includes(a.numero);
        const nuevas = existe
          ? state.comparadas.filter((x) => x !== a.numero)
          : [...state.comparadas, a.numero].slice(-MAX_COMPARADAS);
        return {
          ...state,
          comparadas: nuevas,
          seleccionadoNumero: a.numero,
        };
      }
      return { ...state, seleccionadoNumero: a.numero };
    }
    case "DESELECT":
      return { ...state, seleccionadoNumero: null };
    case "TOGGLE_COMPARAR": {
      const existe = state.comparadas.includes(a.numero);
      const nuevas = existe
        ? state.comparadas.filter((x) => x !== a.numero)
        : [...state.comparadas, a.numero].slice(-MAX_COMPARADAS);
      return {
        ...state,
        comparadas: nuevas,
        modoComparar: nuevas.length > 0 ? state.modoComparar : false,
      };
    }
    case "TOGGLE_MODO_COMPARAR": {
      const nextModo = !state.modoComparar;
      // Seed comparison with currently selected station if turning on compare mode
      const seed =
        nextModo && state.comparadas.length === 0 && state.seleccionadoNumero
          ? [state.seleccionadoNumero]
          : state.comparadas;
      return { ...state, modoComparar: nextModo, comparadas: seed };
    }
    case "CLEAR_COMPARAR":
      return { ...state, comparadas: [], modoComparar: false };
    case "SET_PUNTO":
      return {
        ...state,
        punto: a.punto,
        modoFijar: false,
        orden: a.activarCerca !== false ? "cerca" : state.orden,
      };
    case "CLEAR_PUNTO":
      return {
        ...state,
        punto: null,
        orden: state.orden === "cerca" ? "precio" : state.orden,
      };
    case "TOGGLE_MODO_FIJAR":
      return { ...state, modoFijar: !state.modoFijar };
    case "SET_BASE":
      return {
        ...state,
        baseNumero: a.numero,
        seleccionadoNumero:
          state.seleccionadoNumero === a.numero ? null : state.seleccionadoNumero,
      };
    case "RESET_BASE":
      return { ...state, baseNumero: null };
    case "SET_CALC_TIPO":
      return {
        ...state,
        calc: { tipo: a.tipo, monto: a.tipo === "litros" ? 40 : 500 },
      };
    case "SET_CALC_MONTO":
      return { ...state, calc: { ...state.calc, monto: a.monto } };
    case "CHANGE_MUNICIPIO": {
      const gpsActivo = state.punto && !state.punto.manual ? state.punto : null;
      return {
        ...state,
        filtroCategoria: null,
        seleccionadoNumero: null,
        comparadas: [],
        modoComparar: false,
        baseNumero: null,
        modoFijar: false,
        punto: gpsActivo,
        orden: gpsActivo ? "cerca" : "precio",
      };
    }
    case "RESET":
      return estadoInicial;
    default:
      return state;
  }
}

export function useGasolinaState() {
  return useReducer(reducer, estadoInicial);
}
