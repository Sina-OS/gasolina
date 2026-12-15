import { useEffect, useRef, useState } from "preact/hooks";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import type { Categoria } from "@/lib/precios";
import { formatearNombreEstacion, formatearPesos } from "@/lib/format";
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

/** Below zoom 12, all price capsules collapse into simple pins to avoid label overlap. */
const ZOOM_SOFT_RESET = 12;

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
  esComparada: boolean,
  prefijoHtml: string,
  esMejorPrecioNoComp: boolean,
): L.DivIcon {
  const texto = `$${precio.toFixed(2)}`;

  // Active/focused station (from map tap, comparison click, or calculator): inverted White bg + Purple text
  if (activoInvertido) {
    return L.divIcon({
      html: `<div class="gas-pin-capsule gas-pin-capsule--selected-inverted">${prefijoHtml}${texto}</div>`,
      className: "",
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  if (esMejorPrecioNoComp) {
    return L.divIcon({
      html: `<div class="gas-pin-capsule gas-pin-capsule--best">${prefijoHtml}${texto}</div>`,
      className: "",
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  const ring = esComparada
    ? `box-shadow:0 0 0 3px ${bgHex}40, 0 4px 12px rgba(20,16,12,0.34);`
    : "";
  const cls = esComparada ? "gas-pin-capsule gas-pin-capsule--active" : "gas-pin-capsule";

  return L.divIcon({
    html: `<div class="${cls}" style="background:${bgHex};color:#ffffff;${ring}">${prefijoHtml}${texto}</div>`,
    className: "",
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function iconoPunto(hex: string, activoInvertido: boolean, esComparada: boolean): L.DivIcon {
  const sz = activoInvertido ? 16 : esComparada ? 14 : 12;
  if (activoInvertido) {
    return L.divIcon({
      html: `<div class="gas-pin-dot gas-pin-dot--active" style="width:${sz}px;height:${sz}px;background:#ffffff;border:3px solid ${BRAND_SELECTED};box-shadow:0 0 0 3px rgba(122,36,146,0.35),0 2px 6px rgba(0,0,0,0.3)"></div>`,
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
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:${colorHex};border:3px solid #ffffff;box-shadow:0 0 0 4px ${colorHex}35,0 2px 8px rgba(0,0,0,0.35);cursor:grab"></div>`,
    className: "",
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

/**
 * Fits the Leaflet viewport comfortably around the active search radius circle
 * so the full perimeter and nearby stations remain visible (maxZoom 14).
 */
function encuadrarRadio(
  map: L.Map,
  lat: number,
  lng: number,
  radioKm: number,
  bottomPadding: number,
  animate: boolean,
) {
  // Compute geographic bounding box directly from meters radius (1 deg lat ≈ 111.32 km)
  const dLat = radioKm / 111.32;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLng = radioKm / (111.32 * cosLat);
  const circleBounds = L.latLngBounds(
    [lat - dLat, lng - dLng],
    [lat + dLat, lng + dLng],
  );
  map.fitBounds(circleBounds, {
    paddingTopLeft: [36, 72],
    paddingBottomRight: [36, Math.max(40, bottomPadding)],
    maxZoom: 14,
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

/**
 * Native Preact + Leaflet cartographic canvas:
 * - Balanced radius `fitBounds` on GPS / reference point (never over-zooms past perimeter)
 * - Draggable user reference pin for 0-modal relocation
 * - Empty-map click listener collapsing open price labels & closing active floating card
 *   while preserving `comparadas`
 * - Automatic Zoom-Out Soft Reset (`zoom < 12`)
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
  const prevMunicipioKeyRef = useRef<string>("");
  const lastFitTsRef = useRef<number>(0);
  const [zoomActual, setZoomActual] = useState(12);

  const callbacksRef = useRef({ modoFijar, onSelect, onEmptyMapClick, onFijarPunto });
  callbacksRef.current = { modoFijar, onSelect, onEmptyMapClick, onFijarPunto };

  const { tema } = useTheme();

  // 1. Mount / unmount Leaflet map once
  useEffect(() => {
    const el = contenedorRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: CENTRO_MX,
      zoom: 5,
      zoomControl: false,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const tile = L.tileLayer(TILE_URL, {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    const pinLayer = L.layerGroup().addTo(map);

    // Empty-map background click: either places reference point or performs visual soft reset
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

    const fixSize = () => map.invalidateSize();
    requestAnimationFrame(fixSize);
    const ro = new ResizeObserver(fixSize);
    ro.observe(el);

    mapRef.current = map;
    tileRef.current = tile;
    markersLayerRef.current = markersLayer;
    pinLayerRef.current = pinLayer;

    return () => {
      ro.disconnect();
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
      paddingTopLeft: [28, 68],
      paddingBottomRight: [28, Math.max(32, bottomPadding)],
      maxZoom: 14,
    });
    setZoomActual(map.getZoom());
  }, [municipioKey, estaciones, bottomPadding, punto, radioKm]);

  // 5. Render station markers (respecting BOTH empty-map visual reset & zoom < 12 soft reset)
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const paleta = HEX_CATEGORIA[tema];
    const bestHex = tema === "dark" ? "#0d9476" : "#0b8066";
    const colapsarTodo = etiquetasColapsadas || zoomActual < ZOOM_SOFT_RESET;
    const mostrarTodasCapsulas =
      !colapsarTodo && (zoomActual >= 14 || estaciones.length <= 16);
    const focoActivoNumero = previewMapa?.numero ?? seleccionadoNumero;

    for (const e of estaciones) {
      const activoInvertido = focoActivoNumero === e.numero;
      const compRank = rankComparadaPorNumero[e.numero];
      const esComp = compRank != null;
      const destacado = activoInvertido || esComp;
      const fueraDeRadio = punto != null && e.dentroRadio === false && !destacado;

      const esTopDestacada =
        punto != null
          ? e.dentroRadio === true && (e.esMasBarataRef || (e.rankPrecio ?? 999) <= 5)
          : e.esMasBarataRef || (e.rankPrecio ?? 999) <= 5;

      const usarCapsula =
        !colapsarTodo && (destacado || esTopDestacada || mostrarTodasCapsulas);

      const bgColor = esComp
        ? BRAND_SELECTED
        : e.esMasBarataRef
          ? bestHex
          : paleta[e.categoria];

      const starColor = activoInvertido ? "#d97706" : "#fbbf24";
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
            esComp,
            prefijoHtml,
            !!e.esMasBarataRef && !esComp,
          )
        : iconoPunto(bgColor, activoInvertido, esComp);

      const zOffset = activoInvertido
        ? 1000
        : esComp
          ? 920
          : e.esMasBarataRef
            ? 700
            : esTopDestacada
              ? 400
              : 0;

      const marker = L.marker([e.lat, e.lng], {
        icon,
        opacity: fueraDeRadio ? 0.5 : 1,
        interactive: true,
        zIndexOffset: zOffset,
      });

      const nombreLimpio = formatearNombreEstacion(e.nombre, e.numero);
      marker.bindTooltip(
        `<strong>${escapeHtml(nombreLimpio)}</strong><br/>${escapeHtml(
          formatearPesos(e.precio),
        )} · ${e.esMasBarataRef ? "★ Más barata" : e.categoria}`,
        { direction: "top", offset: [0, usarCapsula ? -14 : -8] },
      );

      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        callbacksRef.current.onSelect(e.numero);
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
  ]);

  // 6. Center on focused or non-destructively previewed station without excessive zoom
  useEffect(() => {
    const map = mapRef.current;
    const targetNum = previewMapa?.numero ?? seleccionadoNumero;
    if (!map || !targetNum) return;
    const target = estaciones.find((x) => x.numero === targetNum);
    if (!target) return;

    const nextZoom = Math.min(Math.max(map.getZoom(), 13), 15);
    centrarEstacion(map, target.lat, target.lng, nextZoom, bottomPadding);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewMapa, seleccionadoNumero]);

  // 7. Balanced `fitBounds` around the search radius circle when GPS / point / radius updates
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
        punto.manual
          ? "Tu punto (arrástralo para mover)"
          : "Tu ubicación (arrástrala para ajustar)",
        { direction: "top", offset: [0, -10] },
      );
    }

    dragPin.on("dragend", () => {
      const pos = dragPin.getLatLng();
      callbacksRef.current.onFijarPunto(pos.lat, pos.lng);
    });

    dragPin.addTo(layer);
  }, [punto, radioKm, zoomActual, etiquetasColapsadas]);

  return (
    <div
      ref={contenedorRef}
      className="isolate size-full min-h-[360px] overflow-hidden rounded-[var(--radius-card)] border border-sand-200"
    />
  );
}
