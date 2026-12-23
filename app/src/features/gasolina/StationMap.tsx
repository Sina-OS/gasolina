import { useEffect, useRef, useState } from "preact/hooks";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import type { Categoria } from "@/lib/precios";
import { formatearNombreEstacion, formatearPesos } from "@/lib/format";
import { etiquetaCategoria, useI18n } from "@/lib/i18n";
import { useTheme } from "@/components/theme/ThemeProvider";
import type { PreviewMapa, PuntoUsuario } from "@/features/gasolina/useGasolinaState";

export interface MarcadorEstacion {
  numero: string;
  nombre: string;
  lat: number;
  lng: number;
  precio: number;
  categoria: Categoria;
  rankPrecio?: number;
  dentroRadio?: boolean;
  esMasBarataRef?: boolean;
}

interface Props {
  municipioKey: string;
  estaciones: MarcadorEstacion[];
  seleccionadoNumero: string | null;
  previewMapa: PreviewMapa | null;
  rankComparadaPorNumero: Record<string, number>;
  etiquetasColapsadas: boolean;
  radioKm: number;
  punto: PuntoUsuario | null;
  modoFijar: boolean;
  bottomPadding?: number;
  onSelect: (numero: string) => void;
  onEmptyMapClick: () => void;
  onFijarPunto: (lat: number, lng: number) => void;
}

const CENTRO_MX: [number, number] = [23.6345, -102.5528];
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const DARK_TILE_CLASSES = ["brightness-90", "invert", "hue-rotate-180", "contrast-95"];

/** Below zoom 11.25, all price capsules collapse into simple dots (allows 5 km radius framing on narrow phones). */
const ZOOM_SOFT_RESET = 11.25;
/** Rectangular AABB screen-space collision box matching ~62×24 px price capsules (+ breathing margin). */
const PILL_COLLIDE_X = 62;
const PILL_COLLIDE_Y = 25;
/** Colliding capsules group into `+N` pills only below zoom 16; at >= 16 all capsules render individually. */
const CLUSTER_MAX_ZOOM = 16;
/** Maximum auto-zoom on cluster click: clear street/block separation without millimetric building zoom. */
const CLUSTER_FLY_MAX_ZOOM = 16.25;

const HEX_CATEGORIA: Record<"light" | "dark", Record<Categoria, string>> = {
  light: {
    Barato: "#3b6b5b",
    Promedio: "#a16f17",
    Caro: "#9e3322",
  },
  dark: {
    Barato: "#366b5a",
    Promedio: "#b07c1e",
    Caro: "#b54230",
  },
};

const BRAND_SELECTED = "#7a2492";
const WARM_BEIGE_LIGHT = "#fbf8f2";
const WARM_BEIGE_DARK = "#f4eee2";

interface InvertedStyle {
  fg: string;
  halo: string;
}

/**
 * WCAG 2.1 AA (>= 4.5:1) verified foreground/border tokens on Warm Beige (`#fbf8f2` / `#f4eee2`):
 * - Compared: #7a2492 (7.94:1 / 7.28:1)
 * - Best #1:  #186840 (6.41:1 / 5.88:1)
 * - Barato:   #2d594a (7.51:1 / 6.89:1)
 * - Promedio: #85580e (5.83:1 / 5.35:1)
 * - Caro:     #9e3322 (6.71:1 / 6.16:1)
 */
const INVERTED_BY_CAT: Record<Categoria, InvertedStyle> = {
  Barato: { fg: "#2d594a", halo: "rgba(59, 107, 91, 0.28)" },
  Promedio: { fg: "#85580e", halo: "rgba(161, 111, 23, 0.28)" },
  Caro: { fg: "#9e3322", halo: "rgba(158, 51, 34, 0.28)" },
};
const INVERTED_BEST: InvertedStyle = { fg: "#186840", halo: "rgba(30, 122, 77, 0.28)" };
const INVERTED_COMPARED: InvertedStyle = { fg: BRAND_SELECTED, halo: "rgba(122, 36, 146, 0.32)" };

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function iconoCapsula(
  precio: number,
  bgHex: string,
  activoInvertido: boolean,
  invertedStyle: InvertedStyle,
  esComparada: boolean,
  prefijoHtml: string,
  esMejorPrecioNoComp: boolean,
  stackExtra: number,
): L.DivIcon {
  const texto = `$${precio.toFixed(2)}`;
  const stackHtml =
    stackExtra > 0
      ? `<span class="gas-pin-stack" aria-hidden="true">+${stackExtra}</span>`
      : "";
  const stackCls = stackExtra > 0 ? " gas-pin-capsule--stacked" : "";

  // Active/focused station: Warm Beige fill + semantic color (purple strictly for compared stations)
  if (activoInvertido) {
    const inlineStyle = `color:${invertedStyle.fg};border:2px solid ${invertedStyle.fg};box-shadow:0 0 0 4px ${invertedStyle.halo}, 0 6px 16px rgba(20,16,12,0.32);`;
    return L.divIcon({
      html: `<div class="gas-pin-capsule gas-pin-capsule--selected-inverted${stackCls}" style="${inlineStyle}">${prefijoHtml}${texto}${stackHtml}</div>`,
      className: "gas-div-icon",
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  if (esMejorPrecioNoComp) {
    return L.divIcon({
      html: `<div class="gas-pin-capsule gas-pin-capsule--best${stackCls}">${prefijoHtml}${texto}${stackHtml}</div>`,
      className: "gas-div-icon",
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  const ring = esComparada
    ? `box-shadow:0 0 0 3px ${bgHex}40, 0 4px 12px rgba(20,16,12,0.34);`
    : "";
  const cls = esComparada
    ? `gas-pin-capsule gas-pin-capsule--active${stackCls}`
    : `gas-pin-capsule${stackCls}`;

  return L.divIcon({
    html: `<div class="${cls}" style="background:${bgHex};color:${WARM_BEIGE_LIGHT};${ring}">${prefijoHtml}${texto}${stackHtml}</div>`,
    className: "gas-div-icon",
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function iconoPunto(
  hex: string,
  activoInvertido: boolean,
  invertedStyle: InvertedStyle,
  esComparada: boolean,
  tema: "light" | "dark",
): L.DivIcon {
  const sz = activoInvertido ? 16 : esComparada ? 14 : 12;
  if (activoInvertido) {
    const beige = tema === "dark" ? WARM_BEIGE_DARK : WARM_BEIGE_LIGHT;
    return L.divIcon({
      html: `<div class="gas-pin-dot gas-pin-dot--active" style="width:${sz}px;height:${sz}px;background:${beige};border:3px solid ${invertedStyle.fg};box-shadow:0 0 0 3px ${invertedStyle.halo},0 2px 6px rgba(0,0,0,0.3)"></div>`,
      className: "gas-div-icon",
      iconSize: [sz, sz],
      iconAnchor: [sz / 2, sz / 2],
    });
  }
  const ring = esComparada
    ? `0 0 0 3px ${hex}45, 0 2px 6px rgba(0,0,0,0.3)`
    : "0 1px 3px rgba(0,0,0,0.25)";
  return L.divIcon({
    html: `<div class="gas-pin-dot ${esComparada ? "gas-pin-dot--active" : ""}" style="width:${sz}px;height:${sz}px;background:${hex};box-shadow:${ring}"></div>`,
    className: "gas-div-icon",
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
  });
}

function iconoPinUsuario(colorHex: string): L.DivIcon {
  return L.divIcon({
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:${colorHex};border:3px solid ${WARM_BEIGE_LIGHT};box-shadow:0 0 0 4px ${colorHex}35,0 2px 8px rgba(0,0,0,0.35);cursor:grab"></div>`,
    className: "gas-div-icon",
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

/**
 * Fits the Leaflet viewport tightly & proportionally (~80-85% of minor axis)
 * around the active search radius circle using fractional zoom (`zoomSnap: 0.25`).
 */
function encuadrarRadio(
  map: L.Map,
  lat: number,
  lng: number,
  radioKm: number,
  bottomPadding: number,
  animate: boolean,
) {
  const dLat = radioKm / 111.32;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLng = radioKm / (111.32 * cosLat);
  const circleBounds = L.latLngBounds(
    [lat - dLat, lng - dLng],
    [lat + dLat, lng + dLng],
  );
  map.fitBounds(circleBounds, {
    paddingTopLeft: [18, 52],
    paddingBottomRight: [18, Math.max(22, bottomPadding)],
    maxZoom: 16,
    animate,
  });
}

function centrarEstacion(
  map: L.Map,
  lat: number,
  lng: number,
  zoom: number,
  bottomPadding: number,
) {
  let destino: L.LatLngExpression = [lat, lng];
  if (bottomPadding > 60) {
    const targetPt = map.project([lat, lng], zoom);
    const offsetPt = L.point(targetPt.x, targetPt.y + bottomPadding * 0.28);
    destino = map.unproject(offsetPt, zoom);
  }
  map.setView(destino, zoom, { animate: true, duration: 0.4 });
}

interface CollisionCluster {
  id: string;
  anchor: L.Point;
  sumX: number;
  sumY: number;
  cLat: number;
  cLng: number;
  members: MarcadorEstacion[];
}

/**
 * Rectangular AABB collision grouping matching ~62×24 px price capsules.
 * Sorted cheapest-first so collapsed cluster pills always surface the lowest price
 * in the group and hide occluded child capsules cleanly.
 */
function detectarColisionesCapsulas(
  map: L.Map,
  candidatas: MarcadorEstacion[],
): { clusters: CollisionCluster[]; clusterPorNumero: Map<string, CollisionCluster> } {
  const ordenadas = [...candidatas].sort(
    (a, b) =>
      (a.esMasBarataRef ? 0 : 1) - (b.esMasBarataRef ? 0 : 1) ||
      a.precio - b.precio ||
      a.numero.localeCompare(b.numero),
  );

  const clusters: CollisionCluster[] = [];
  const clusterPorNumero = new Map<string, CollisionCluster>();

  for (const est of ordenadas) {
    const pt = map.latLngToLayerPoint([est.lat, est.lng]);
    let match: CollisionCluster | null = null;
    let bestScore = Infinity;

    for (const c of clusters) {
      const dx = Math.abs(pt.x - c.anchor.x);
      const dy = Math.abs(pt.y - c.anchor.y);
      if (dx < PILL_COLLIDE_X && dy < PILL_COLLIDE_Y) {
        const score = dx + dy * 2;
        if (score < bestScore) {
          bestScore = score;
          match = c;
        }
      }
    }

    if (match) {
      match.members.push(est);
      match.sumX += pt.x;
      match.sumY += pt.y;
      const n = match.members.length;
      match.anchor = L.point(match.sumX / n, match.sumY / n);
      match.cLat = match.members.reduce((s, m) => s + m.lat, 0) / n;
      match.cLng = match.members.reduce((s, m) => s + m.lng, 0) / n;
      clusterPorNumero.set(est.numero, match);
    } else {
      const nuevo: CollisionCluster = {
        id: est.numero,
        anchor: pt,
        sumX: pt.x,
        sumY: pt.y,
        cLat: est.lat,
        cLng: est.lng,
        members: [est],
      };
      clusters.push(nuevo);
      clusterPorNumero.set(est.numero, nuevo);
    }
  }

  return { clusters, clusterPorNumero };
}

/**
 * Lineless micro-decollision at street zoom (`>= CLUSTER_MAX_ZOOM`):
 * gently nudges co-located opposite-corner capsules by a few pixels along the shortest
 * clearing axis so prices remain 100% readable without connector lines or millimetric zoom.
 */
function despejarSolapeCapsulas(
  map: L.Map,
  candidatas: MarcadorEstacion[],
): Map<string, L.LatLng> {
  const ordenadas = [...candidatas].sort((a, b) => a.numero.localeCompare(b.numero));
  const pts = ordenadas.map((e) => {
    const p = map.latLngToLayerPoint([e.lat, e.lng]);
    return { numero: e.numero, x: p.x, y: p.y, moved: false };
  });

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[j].x - pts[i].x;
        const dy = pts[j].y - pts[i].y;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < PILL_COLLIDE_X && absY < PILL_COLLIDE_Y) {
          const needX = PILL_COLLIDE_X + 4 - absX;
          const needY = PILL_COLLIDE_Y + 4 - absY;
          if (needY <= needX) {
            const dir = dy === 0 ? (dx >= 0 ? 1 : -1) : Math.sign(dy);
            const push = needY / 2;
            pts[i].y -= dir * push;
            pts[j].y += dir * push;
          } else {
            const dir = dx === 0 ? 1 : Math.sign(dx);
            const push = needX / 2;
            pts[i].x -= dir * push;
            pts[j].x += dir * push;
          }
          pts[i].moved = true;
          pts[j].moved = true;
        }
      }
    }
  }

  const out = new Map<string, L.LatLng>();
  for (const p of pts) {
    if (p.moved) {
      out.set(p.numero, map.layerPointToLatLng(L.point(p.x, p.y)));
    }
  }
  return out;
}

/**
 * Native Preact + Leaflet cartographic canvas:
 * - Fractional zoom (`zoomSnap: 0.25`) + tight proportional radius `fitBounds`
 * - Rectangular AABB price-pill clustering below zoom 16 hiding occluded child capsules cleanly
 * - Zoom-only cluster expansion: always smoothly flies to a comfortable street-context zoom
 *   (capped at 16.25 — never millimetric zoom, zero spiderfy connector lines)
 * - Warm Beige semantic inversion for non-compared selected pins; Purple strictly for compared pins
 */
export default function StationMap({
  municipioKey,
  estaciones,
  seleccionadoNumero,
  previewMapa,
  rankComparadaPorNumero,
  etiquetasColapsadas,
  radioKm,
  punto,
  modoFijar,
  bottomPadding = 32,
  onSelect,
  onEmptyMapClick,
  onFijarPunto,
}: Props) {
  const contenedorRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const pinLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByNumRef = useRef<
    Map<
      string,
      {
        marker: L.Marker;
        iconKey: string;
        lat: number;
        lng: number;
        z: number;
        opacity: number;
        tip: string;
        tipOffsetY: number;
      }
    >
  >(new Map());
  const clickActionsRef = useRef<Map<string, (map: L.Map) => void>>(new Map());
  const prevMunicipioKeyRef = useRef<string>("");
  const lastFitTsRef = useRef<number>(0);
  const [zoomActual, setZoomActual] = useState(12);

  const callbacksRef = useRef({
    modoFijar,
    bottomPadding,
    onSelect,
    onEmptyMapClick,
    onFijarPunto,
  });
  callbacksRef.current = {
    modoFijar,
    bottomPadding,
    onSelect,
    onEmptyMapClick,
    onFijarPunto,
  };

  const { tema } = useTheme();
  const { lang, t } = useI18n();

  // 1. Mount / unmount Leaflet map once (with fractional zoom for proportional 2 km / 5 km framing)
  useEffect(() => {
    const el = contenedorRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: CENTRO_MX,
      zoom: 5,
      zoomControl: false,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 90,
      zoomAnimationThreshold: 8,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const tile = L.tileLayer(TILE_URL, {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    const pinLayer = L.layerGroup().addTo(map);

    map.on("click", (ev: L.LeafletMouseEvent) => {
      const cb = callbacksRef.current;
      if (cb.modoFijar) {
        cb.onFijarPunto(ev.latlng.lat, ev.latlng.lng);
      } else {
        markersLayer.eachLayer((l) => l.closeTooltip());
        cb.onEmptyMapClick();
      }
    });

    map.on("zoomend", () => {
      const z = map.getZoom();
      setZoomActual(z);
      if (z < ZOOM_SOFT_RESET) {
        markersLayer.eachLayer((l) => l.closeTooltip());
      }
    });

    const fixSize = () => map.invalidateSize({ pan: false });
    requestAnimationFrame(fixSize);
    const ro = new ResizeObserver(fixSize);
    ro.observe(el);

    mapRef.current = map;
    tileRef.current = tile;
    markersLayerRef.current = markersLayer;
    pinLayerRef.current = pinLayer;

    return () => {
      ro.disconnect();
      markersByNumRef.current.clear();
      clickActionsRef.current.clear();
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      markersLayerRef.current = null;
      pinLayerRef.current = null;
    };
  }, []);

  // 2. Sync dark-mode CSS filter on the tile container
  useEffect(() => {
    const tileEl = tileRef.current?.getContainer();
    if (!tileEl) return;
    if (tema === "dark") tileEl.classList.add(...DARK_TILE_CLASSES);
    else tileEl.classList.remove(...DARK_TILE_CLASSES);
  }, [tema]);

  // 3. Crosshair cursor when pin-placement mode is active
  useEffect(() => {
    const el = contenedorRef.current;
    if (!el) return;
    el.classList.toggle("cursor-crosshair", modoFijar);
  }, [modoFijar]);

  // 4. Fit bounds ONLY when municipality changes (preserves user center & zoom across Magna/Premium/Diésel switches)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !municipioKey || estaciones.length === 0) return;
    if (prevMunicipioKeyRef.current === municipioKey) return;
    prevMunicipioKeyRef.current = municipioKey;

    if (punto) {
      if (punto.fitTs != null) lastFitTsRef.current = punto.fitTs;
      encuadrarRadio(map, punto.lat, punto.lng, radioKm, bottomPadding, false);
      setZoomActual(map.getZoom());
      return;
    }

    const bounds = L.latLngBounds(
      estaciones.map((e) => [e.lat, e.lng] as [number, number]),
    );
    map.fitBounds(bounds, {
      paddingTopLeft: [24, 62],
      paddingBottomRight: [24, Math.max(28, bottomPadding)],
      maxZoom: 14.5,
    });
    setZoomActual(map.getZoom());
  }, [municipioKey, estaciones, bottomPadding, punto, radioKm]);

  // 5. Render station markers incrementally (reusing DOM nodes for silky GPU zoom) + AABB pill clustering
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    const paleta = HEX_CATEGORIA[tema];
    const bestHex = tema === "dark" ? "#1f8253" : "#1e7a4d";
    const colapsarTodo = etiquetasColapsadas || zoomActual < ZOOM_SOFT_RESET;
    const mostrarTodasCapsulas =
      !colapsarTodo && (zoomActual >= 13.75 || estaciones.length <= 16);
    const focoActivoNumero = previewMapa?.numero ?? seleccionadoNumero;

    const esCapsulaBase = (e: MarcadorEstacion): boolean => {
      if (colapsarTodo) return false;
      const activo = focoActivoNumero === e.numero;
      const comp = rankComparadaPorNumero[e.numero] != null;
      const top =
        punto != null
          ? e.dentroRadio === true && (e.esMasBarataRef || (e.rankPrecio ?? 999) <= 5)
          : e.esMasBarataRef || (e.rankPrecio ?? 999) <= 5;
      return activo || comp || top || mostrarTodasCapsulas;
    };

    const candidatasCapsula = colapsarTodo ? [] : estaciones.filter(esCapsulaBase);
    const agruparEnZoomActual = !colapsarTodo && zoomActual < CLUSTER_MAX_ZOOM;

    // Below zoom 16, collapse colliding pills into clean `+N` clusters (keeping active/compared pins exempt)
    const candidatasCluster = agruparEnZoomActual
      ? candidatasCapsula.filter(
          (e) => e.numero !== focoActivoNumero && rankComparadaPorNumero[e.numero] == null,
        )
      : [];
    const { clusterPorNumero } = agruparEnZoomActual
      ? detectarColisionesCapsulas(map, candidatasCluster)
      : { clusterPorNumero: new Map<string, CollisionCluster>() };

    // At zoom >= 16, render all pills individually with lineless micro-decollision for opposite-corner overlaps
    const posDespejadaPorNumero =
      !colapsarTodo && !agruparEnZoomActual
        ? despejarSolapeCapsulas(map, candidatasCapsula)
        : new Map<string, L.LatLng>();

    const visibles = new Set<string>();
    const existingMap = markersByNumRef.current;
    const actionsMap = clickActionsRef.current;

    for (const e of estaciones) {
      const activoInvertido = focoActivoNumero === e.numero;
      const compRank = rankComparadaPorNumero[e.numero];
      const esComp = compRank != null;
      const destacado = activoInvertido || esComp;
      const fueraDeRadio = punto != null && e.dentroRadio === false && !destacado;

      const cluster = clusterPorNumero.get(e.numero);
      const enColision = agruparEnZoomActual && cluster != null && cluster.members.length >= 2;

      // Hide occluded child pills while a cluster is collapsed (only 1 crisp aggregate pill renders)
      if (enColision && cluster.id !== e.numero) {
        continue;
      }

      visibles.add(e.numero);

      const esClusterColapsado = enColision && cluster.id === e.numero;
      const stackExtra = esClusterColapsado ? cluster.members.length - 1 : 0;
      const usarCapsula = esCapsulaBase(e);

      const bgColor = esComp
        ? BRAND_SELECTED
        : e.esMasBarataRef
          ? bestHex
          : paleta[e.categoria];

      // Purple strictly reserved for compared stations; non-compared selected pins invert semantically
      const invertedStyle = esComp
        ? INVERTED_COMPARED
        : e.esMasBarataRef
          ? INVERTED_BEST
          : INVERTED_BY_CAT[e.categoria];

      const esMejorPrecioNoComp = !!e.esMasBarataRef && !esComp;
      const iconKey = `${usarCapsula ? "C" : "D"}|${e.precio.toFixed(2)}|${bgColor}|${activoInvertido ? "I" : "N"}|${invertedStyle.fg}|${esComp ? compRank : 0}|${esMejorPrecioNoComp ? 1 : 0}|${stackExtra}|${tema}`;

      const esTopDestacada =
        punto != null
          ? e.dentroRadio === true && (e.esMasBarataRef || (e.rankPrecio ?? 999) <= 5)
          : e.esMasBarataRef || (e.rankPrecio ?? 999) <= 5;

      const baseZ = activoInvertido
        ? 1000
        : esComp
          ? 920
          : e.esMasBarataRef
            ? 700
            : esTopDestacada
              ? 400
              : 0;
      const zOffset = esClusterColapsado ? baseZ + 90 : baseZ;
      const opacity = fueraDeRadio && !esClusterColapsado ? 0.5 : 1;

      const nudgedPos = posDespejadaPorNumero.get(e.numero);
      const markerLat = esClusterColapsado
        ? cluster.cLat
        : nudgedPos
          ? nudgedPos.lat
          : e.lat;
      const markerLng = esClusterColapsado
        ? cluster.cLng
        : nudgedPos
          ? nudgedPos.lng
          : e.lng;

      const tipOffsetY = esClusterColapsado || usarCapsula ? -14 : -8;
      const tipHtml = esClusterColapsado
        ? escapeHtml(t.clusterTooltip(cluster.members.length, formatearPesos(e.precio)))
        : `<strong>${escapeHtml(formatearNombreEstacion(e.nombre, e.numero))}</strong><br/>${escapeHtml(
            formatearPesos(e.precio),
          )} · ${e.esMasBarataRef ? t.mapCheapestTag : etiquetaCategoria(e.categoria, lang)}`;

      const clusterSnapshot = esClusterColapsado && cluster ? cluster : null;
      actionsMap.set(e.numero, (mapInst) => {
        const cb = callbacksRef.current;
        if (clusterSnapshot) {
          layer.eachLayer((l) => l.closeTooltip());
          const z0 = mapInst.getZoom();
          const pts = clusterSnapshot.members.map((m) =>
            mapInst.latLngToLayerPoint([m.lat, m.lng]),
          );
          let minNorm = Infinity;
          for (let i = 0; i < pts.length; i++) {
            for (let j = i + 1; j < pts.length; j++) {
              const norm = Math.max(
                Math.abs(pts[i].x - pts[j].x) / PILL_COLLIDE_X,
                Math.abs(pts[i].y - pts[j].y) / PILL_COLLIDE_Y,
              );
              if (norm < minNorm) minNorm = norm;
            }
          }
          const sepZoom = z0 + Math.log2(1.85 / Math.max(minNorm, 0.02));
          const snappedSepZoom = Math.ceil(sepZoom * 4) / 4;
          const clusterBounds = L.latLngBounds(
            clusterSnapshot.members.map((m) => [m.lat, m.lng] as [number, number]),
          );
          const fitZoom = mapInst.getBoundsZoom(
            clusterBounds,
            false,
            L.point(88, Math.max(100, cb.bottomPadding + 56)),
          );
          const minStep = Math.min(CLUSTER_FLY_MAX_ZOOM, z0 + 1.25);
          const nextZoom = Math.min(
            CLUSTER_FLY_MAX_ZOOM,
            Math.max(minStep, Math.min(snappedSepZoom, fitZoom)),
          );
          let destino: L.LatLngExpression = [clusterSnapshot.cLat, clusterSnapshot.cLng];
          if (cb.bottomPadding > 60) {
            const targetPt = mapInst.project(
              [clusterSnapshot.cLat, clusterSnapshot.cLng],
              nextZoom,
            );
            destino = mapInst.unproject(
              L.point(targetPt.x, targetPt.y + cb.bottomPadding * 0.28),
              nextZoom,
            );
          }
          // Native GPU CSS3 zoom transition (never CPU-bound flyTo frame loop)
          mapInst.setView(destino, nextZoom, { animate: true });
          return;
        }
        cb.onSelect(e.numero);
      });

      const buildIcon = () => {
        const prefijoHtml = esComp ? `<span aria-hidden="true">#${compRank} </span>` : "";
        return usarCapsula
          ? iconoCapsula(
              e.precio,
              bgColor,
              activoInvertido,
              invertedStyle,
              esComp,
              prefijoHtml,
              esMejorPrecioNoComp,
              stackExtra,
            )
          : iconoPunto(bgColor, activoInvertido, invertedStyle, esComp, tema);
      };

      const existing = existingMap.get(e.numero);
      if (existing) {
        if (existing.lat !== markerLat || existing.lng !== markerLng) {
          existing.marker.setLatLng([markerLat, markerLng]);
          existing.lat = markerLat;
          existing.lng = markerLng;
        }
        if (existing.iconKey !== iconKey) {
          existing.marker.setIcon(buildIcon());
          existing.iconKey = iconKey;
        }
        if (existing.z !== zOffset) {
          existing.marker.setZIndexOffset(zOffset);
          existing.z = zOffset;
        }
        if (existing.opacity !== opacity) {
          existing.marker.setOpacity(opacity);
          existing.opacity = opacity;
        }
        if (existing.tipOffsetY !== tipOffsetY) {
          existing.marker.unbindTooltip();
          existing.marker.bindTooltip(tipHtml, {
            direction: "top",
            offset: [0, tipOffsetY],
          });
          existing.tip = tipHtml;
          existing.tipOffsetY = tipOffsetY;
        } else if (existing.tip !== tipHtml) {
          existing.marker.setTooltipContent(tipHtml);
          existing.tip = tipHtml;
        }
      } else {
        const marker = L.marker([markerLat, markerLng], {
          icon: buildIcon(),
          opacity,
          interactive: true,
          zIndexOffset: zOffset,
        });
        marker.bindTooltip(tipHtml, {
          direction: "top",
          offset: [0, tipOffsetY],
        });
        const num = e.numero;
        marker.on("click", (ev) => {
          L.DomEvent.stopPropagation(ev);
          const mapInst = mapRef.current;
          const fn = clickActionsRef.current.get(num);
          if (mapInst && fn) fn(mapInst);
        });
        marker.addTo(layer);
        existingMap.set(e.numero, {
          marker,
          iconKey,
          lat: markerLat,
          lng: markerLng,
          z: zOffset,
          opacity,
          tip: tipHtml,
          tipOffsetY,
        });
      }
    }

    // Remove markers that became hidden inside a cluster or belonged to the previous municipality
    for (const [num, entry] of existingMap.entries()) {
      if (!visibles.has(num)) {
        layer.removeLayer(entry.marker);
        existingMap.delete(num);
        actionsMap.delete(num);
      }
    }
  }, [
    estaciones,
    seleccionadoNumero,
    previewMapa,
    rankComparadaPorNumero,
    etiquetasColapsadas,
    punto,
    tema,
    zoomActual,
    lang,
    t,
  ]);

  // 6. Center on focused or non-destructively previewed station without zooming back out
  useEffect(() => {
    const map = mapRef.current;
    const targetNum = previewMapa?.numero ?? seleccionadoNumero;
    if (!map || !targetNum) return;
    const target = estaciones.find((x) => x.numero === targetNum);
    if (!target) return;

    const currentZ = map.getZoom();
    const nextZoom = currentZ < 14 ? 14.5 : currentZ;
    centrarEstacion(map, target.lat, target.lng, nextZoom, bottomPadding);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewMapa, seleccionadoNumero]);

  // 7. Proportional `fitBounds` around the search radius circle when GPS / point / radius updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !punto?.fitTs) return;
    if (lastFitTsRef.current === punto.fitTs) return;
    lastFitTsRef.current = punto.fitTs;

    encuadrarRadio(map, punto.lat, punto.lng, radioKm, bottomPadding, true);
    setZoomActual(map.getZoom());
  }, [punto, radioKm, bottomPadding]);

  // 8. Render perimeter circle + draggable user reference pin
  useEffect(() => {
    const layer = pinLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!punto) return;

    const colorFill = punto.manual ? "#7a2492" : "#0071e3";
    L.circle([punto.lat, punto.lng], {
      radius: radioKm * 1000,
      color: colorFill,
      weight: 1.6,
      dashArray: "6 4",
      fillColor: colorFill,
      fillOpacity: 0.06,
      interactive: false,
    }).addTo(layer);

    const dragPin = L.marker([punto.lat, punto.lng], {
      icon: iconoPinUsuario(colorFill),
      draggable: true,
      zIndexOffset: 1100,
    });

    if (!etiquetasColapsadas && zoomActual >= ZOOM_SOFT_RESET) {
      dragPin.bindTooltip(
        punto.manual ? t.mapPinManualTip : t.mapPinGpsTip,
        { direction: "top", offset: [0, -10] },
      );
    }

    dragPin.on("dragend", () => {
      const pos = dragPin.getLatLng();
      callbacksRef.current.onFijarPunto(pos.lat, pos.lng);
    });

    dragPin.addTo(layer);
  }, [punto, radioKm, zoomActual, etiquetasColapsadas, t]);

  return (
    <div
      ref={contenedorRef}
      className="isolate size-full min-h-[360px] overflow-hidden rounded-[var(--radius-card)] border border-sand-200"
    />
  );
}
