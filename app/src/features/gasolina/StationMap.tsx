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
  comparandoEncadenado?: boolean;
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
/** Screen-space distance threshold (px) for overlapping station collision clustering & spiderfy. */
const COLLISION_PX = 32;

const HEX_CATEGORIA: Record<"light" | "dark", Record<Categoria, string>> = {
  light: {
    Barato: "#2b6a58",
    Promedio: "#a16f17",
    Caro: "#9e3322",
  },
  dark: {
    Barato: "#3a7d69",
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
 * - Compared: #7a2492 (7.93:1 / 7.33:1)
 * - Best #1:  #086e57 (5.85:1 / 5.40:1)
 * - Barato:   #245e4e (6.80:1 / 6.29:1)
 * - Promedio: #85580e (5.82:1 / 5.37:1)
 * - Caro:     #9e3322 (6.72:1 / 6.21:1)
 */
const INVERTED_BY_CAT: Record<Categoria, InvertedStyle> = {
  Barato: { fg: "#245e4e", halo: "rgba(43, 106, 88, 0.28)" },
  Promedio: { fg: "#85580e", halo: "rgba(161, 111, 23, 0.28)" },
  Caro: { fg: "#9e3322", halo: "rgba(158, 51, 34, 0.28)" },
};
const INVERTED_BEST: InvertedStyle = { fg: "#086e57", halo: "rgba(11, 128, 102, 0.28)" };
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
      className: "",
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  if (esMejorPrecioNoComp) {
    return L.divIcon({
      html: `<div class="gas-pin-capsule gas-pin-capsule--best${stackCls}">${prefijoHtml}${texto}${stackHtml}</div>`,
      className: "",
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
    className: "",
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
      className: "",
      iconSize: [sz, sz],
      iconAnchor: [sz / 2, sz / 2],
    });
  }
  const ring = esComparada
    ? `0 0 0 3px ${hex}45, 0 2px 6px rgba(0,0,0,0.3)`
    : "0 1px 3px rgba(0,0,0,0.25)";
  return L.divIcon({
    html: `<div class="gas-pin-dot ${esComparada ? "gas-pin-dot--active" : ""}" style="width:${sz}px;height:${sz}px;background:${hex};box-shadow:${ring}"></div>`,
    className: "",
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
  });
}

function iconoPinUsuario(colorHex: string): L.DivIcon {
  return L.divIcon({
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:${colorHex};border:3px solid ${WARM_BEIGE_LIGHT};box-shadow:0 0 0 4px ${colorHex}35,0 2px 8px rgba(0,0,0,0.35);cursor:grab"></div>`,
    className: "",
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
  members: MarcadorEstacion[];
}

/**
 * Groups markers within `< COLLISION_PX` screen distance (cheapest-first leader)
 * so overlapping stations show a stack cue and radially spiderfy on tap.
 */
function detectarColisiones(
  map: L.Map,
  estaciones: MarcadorEstacion[],
): { clusters: CollisionCluster[]; clusterPorNumero: Map<string, CollisionCluster> } {
  const ordenadas = [...estaciones].sort(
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
    for (const c of clusters) {
      if (pt.distanceTo(c.anchor) < COLLISION_PX) {
        match = c;
        break;
      }
    }
    if (match) {
      match.members.push(est);
      clusterPorNumero.set(est.numero, match);
    } else {
      const nuevo: CollisionCluster = { id: est.numero, anchor: pt, members: [est] };
      clusters.push(nuevo);
      clusterPorNumero.set(est.numero, nuevo);
    }
  }

  return { clusters, clusterPorNumero };
}

/**
 * Computes capsule-aware radial screen offsets so fanned-out ~62×22 px capsules
 * never touch each other while remaining ~28–36 px from their true anchor.
 */
function offsetSpiderfy(idx: number, total: number): [number, number] {
  if (total === 2) {
    return idx === 0 ? [-18, -22] : [18, 22];
  }
  const rx = total <= 4 ? 36 : 42;
  const ry = total <= 4 ? 28 : 34;
  const angle = -Math.PI / 2 + (2 * Math.PI * idx) / total;
  return [Math.cos(angle) * rx, Math.sin(angle) * ry];
}

/**
 * Native Preact + Leaflet cartographic canvas (v1.4):
 * - Fractional zoom (`zoomSnap: 0.25`) + tight proportional radius `fitBounds`
 * - Lightweight zero-dependency pixel-space spiderfy for overlapping stations (< 32 px)
 * - Warm Beige semantic inversion for non-compared selected pins; Purple strictly for compared pins
 * - Viewport lock across fuel switches (`municipioKey`) & empty-map soft reset
 */
export default function StationMap({
  municipioKey,
  estaciones,
  seleccionadoNumero,
  previewMapa,
  rankComparadaPorNumero,
  comparandoEncadenado = false,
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
  const spiderLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const pinLayerRef = useRef<L.LayerGroup | null>(null);
  const prevMunicipioKeyRef = useRef<string>("");
  const lastFitTsRef = useRef<number>(0);
  const prevZoomRef = useRef<number>(12);
  const [zoomActual, setZoomActual] = useState(12);
  const [spiderClusterId, setSpiderClusterId] = useState<string | null>(null);

  const callbacksRef = useRef({
    modoFijar,
    comparandoEncadenado,
    onSelect,
    onEmptyMapClick,
    onFijarPunto,
  });
  callbacksRef.current = {
    modoFijar,
    comparandoEncadenado,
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
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const tile = L.tileLayer(TILE_URL, {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const spiderLayer = L.layerGroup().addTo(map);
    const markersLayer = L.layerGroup().addTo(map);
    const pinLayer = L.layerGroup().addTo(map);

    map.on("click", (ev: L.LeafletMouseEvent) => {
      const cb = callbacksRef.current;
      if (cb.modoFijar) {
        cb.onFijarPunto(ev.latlng.lat, ev.latlng.lng);
      } else {
        setSpiderClusterId(null);
        markersLayer.eachLayer((l) => l.closeTooltip());
        cb.onEmptyMapClick();
      }
    });

    map.on("zoomend", () => {
      const z = map.getZoom();
      if (z < prevZoomRef.current - 0.05) {
        setSpiderClusterId(null);
      }
      prevZoomRef.current = z;
      setZoomActual(z);
      if (z < ZOOM_SOFT_RESET) {
        markersLayer.eachLayer((l) => l.closeTooltip());
      }
    });

    const fixSize = () => map.invalidateSize();
    requestAnimationFrame(fixSize);
    const ro = new ResizeObserver(fixSize);
    ro.observe(el);

    mapRef.current = map;
    tileRef.current = tile;
    spiderLayerRef.current = spiderLayer;
    markersLayerRef.current = markersLayer;
    pinLayerRef.current = pinLayer;

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      spiderLayerRef.current = null;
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
    setSpiderClusterId(null);

    if (punto) {
      if (punto.fitTs != null) lastFitTsRef.current = punto.fitTs;
      encuadrarRadio(map, punto.lat, punto.lng, radioKm, bottomPadding, false);
      const z = map.getZoom();
      prevZoomRef.current = z;
      setZoomActual(z);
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
    const z = map.getZoom();
    prevZoomRef.current = z;
    setZoomActual(z);
  }, [municipioKey, estaciones, bottomPadding, punto, radioKm]);

  // 5. Render station markers + lightweight pixel-space spiderfy (< 32 px collisions)
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    const spiderLayer = spiderLayerRef.current;
    if (!map || !layer || !spiderLayer) return;
    layer.clearLayers();
    spiderLayer.clearLayers();

    const paleta = HEX_CATEGORIA[tema];
    const bestHex = tema === "dark" ? "#0d9476" : "#0b8066";
    const colapsarTodo = etiquetasColapsadas || zoomActual < ZOOM_SOFT_RESET;
    const mostrarTodasCapsulas =
      !colapsarTodo && (zoomActual >= 13.75 || estaciones.length <= 16);
    const focoActivoNumero = previewMapa?.numero ?? seleccionadoNumero;

    // Screen-space collision clustering when capsules are visible
    const { clusterPorNumero } = colapsarTodo
      ? { clusterPorNumero: new Map<string, CollisionCluster>() }
      : detectarColisiones(map, estaciones);

    // Determine which colliding cluster (if any) is currently fanned out
    const clusterFoco = focoActivoNumero ? clusterPorNumero.get(focoActivoNumero) : null;
    const activeSpiderId =
      spiderClusterId ??
      (clusterFoco && clusterFoco.members.length >= 2 ? clusterFoco.id : null);

    // Precompute temporary spiderfied coordinates + 1px connector lines for the expanded cluster
    const posSpiderPorNumero = new Map<string, L.LatLng>();
    if (!colapsarTodo && activeSpiderId) {
      const expanded = clusterPorNumero.get(activeSpiderId);
      if (expanded && expanded.members.length >= 2) {
        let sumX = 0;
        let sumY = 0;
        for (const m of expanded.members) {
          const p = map.latLngToLayerPoint([m.lat, m.lng]);
          sumX += p.x;
          sumY += p.y;
        }
        const cx = sumX / expanded.members.length;
        const cy = sumY / expanded.members.length;
        const legColor = tema === "dark" ? "#9c9384" : "#6b635a";

        expanded.members.forEach((m, idx) => {
          const [dx, dy] = offsetSpiderfy(idx, expanded.members.length);
          const spiderLatLng = map.layerPointToLatLng(L.point(cx + dx, cy + dy));
          posSpiderPorNumero.set(m.numero, spiderLatLng);

          L.polyline(
            [
              [m.lat, m.lng],
              [spiderLatLng.lat, spiderLatLng.lng],
            ],
            {
              color: legColor,
              weight: 1.2,
              opacity: 0.78,
              dashArray: "2 3",
              interactive: false,
            },
          ).addTo(spiderLayer);

          L.circleMarker([m.lat, m.lng], {
            radius: 2.5,
            color: legColor,
            weight: 1,
            fillColor: WARM_BEIGE_LIGHT,
            fillOpacity: 0.95,
            interactive: false,
          }).addTo(spiderLayer);
        });
      }
    }

    for (const e of estaciones) {
      const activoInvertido = focoActivoNumero === e.numero;
      const compRank = rankComparadaPorNumero[e.numero];
      const esComp = compRank != null;
      const destacado = activoInvertido || esComp;
      const fueraDeRadio = punto != null && e.dentroRadio === false && !destacado;

      const cluster = clusterPorNumero.get(e.numero);
      const enColision = !colapsarTodo && cluster != null && cluster.members.length >= 2;
      const estaSpiderfied = enColision && cluster.id === activeSpiderId;
      const esLiderPilaSinExpandir =
        enColision && !estaSpiderfied && cluster.id === e.numero;
      const stackExtra = esLiderPilaSinExpandir ? cluster.members.length - 1 : 0;

      const esTopDestacada =
        punto != null
          ? e.dentroRadio === true && (e.esMasBarataRef || (e.rankPrecio ?? 999) <= 5)
          : e.esMasBarataRef || (e.rankPrecio ?? 999) <= 5;

      const usarCapsula =
        !colapsarTodo &&
        (destacado || estaSpiderfied || esTopDestacada || mostrarTodasCapsulas);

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

      const starColor = activoInvertido ? "#9a4607" : "#fbbf24";
      let prefijoHtml = "";
      if (e.esMasBarataRef && esComp) {
        prefijoHtml = `<span style="color:${starColor}" aria-hidden="true">★</span><span aria-hidden="true">#${compRank} </span>`;
      } else if (e.esMasBarataRef) {
        prefijoHtml = `<span style="color:${starColor}" aria-hidden="true">★</span>`;
      } else if (esComp) {
        prefijoHtml = `<span aria-hidden="true">#${compRank} </span>`;
      }

      const icon = usarCapsula
        ? iconoCapsula(
            e.precio,
            bgColor,
            activoInvertido,
            invertedStyle,
            esComp,
            prefijoHtml,
            !!e.esMasBarataRef && !esComp,
            stackExtra,
          )
        : iconoPunto(bgColor, activoInvertido, invertedStyle, esComp, tema);

      const baseZ = activoInvertido
        ? 1000
        : estaSpiderfied
          ? 960
          : esComp
            ? 920
            : e.esMasBarataRef
              ? 700
              : esTopDestacada
                ? 400
                : 0;
      const zOffset = esLiderPilaSinExpandir ? baseZ + 90 : baseZ;

      const spiderPos = posSpiderPorNumero.get(e.numero);
      const markerPos: [number, number] = spiderPos
        ? [spiderPos.lat, spiderPos.lng]
        : [e.lat, e.lng];

      const marker = L.marker(markerPos, {
        icon,
        opacity: fueraDeRadio && !estaSpiderfied ? 0.5 : 1,
        interactive: true,
        zIndexOffset: zOffset,
      });

      const nombreLimpio = formatearNombreEstacion(e.nombre, e.numero);
      marker.bindTooltip(
        `<strong>${escapeHtml(nombreLimpio)}</strong><br/>${escapeHtml(
          formatearPesos(e.precio),
        )} · ${e.esMasBarataRef ? t.mapCheapestTag : etiquetaCategoria(e.categoria, lang)}`,
        { direction: "top", offset: [0, usarCapsula ? -14 : -8] },
      );

      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        const cb = callbacksRef.current;
        if (enColision && !estaSpiderfied && cluster) {
          setSpiderClusterId(cluster.id);
          // During chained comparison, expand colliding stack first so user taps the exact station
          if (cb.comparandoEncadenado) return;
        }
        cb.onSelect(e.numero);
      });

      marker.addTo(layer);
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
    spiderClusterId,
    lang,
    t,
  ]);

  // 6. Center on focused or non-destructively previewed station without excessive zoom
  useEffect(() => {
    const map = mapRef.current;
    const targetNum = previewMapa?.numero ?? seleccionadoNumero;
    if (!map || !targetNum) return;
    const target = estaciones.find((x) => x.numero === targetNum);
    if (!target) return;

    const nextZoom = Math.min(Math.max(map.getZoom(), 13.5), 15.5);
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
    const z = map.getZoom();
    prevZoomRef.current = z;
    setZoomActual(z);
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
