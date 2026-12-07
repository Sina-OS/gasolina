import { useEffect, useRef, useState } from "preact/hooks";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import type { Categoria } from "@/lib/precios";
import { formatearPesos } from "@/lib/format";
import { useTheme } from "@/components/theme/ThemeProvider";
import type { PuntoUsuario } from "@/features/gasolina/useGasolinaState";

export interface MarcadorEstacion {
  numero: string;
  nombre: string;
  lat: number;
  lng: number;
  precio: number;
  categoria: Categoria;
  rankPrecio?: number;
  dentroRadio?: boolean;
}

interface Props {
  estaciones: MarcadorEstacion[];
  seleccionadoNumero: string | null;
  comparadasNumeros?: string[];
  hoveredNumero?: string | null;
  filtroCategoria: Categoria | null;
  modoCerca?: boolean;
  radioKm?: number;
  punto: PuntoUsuario | null;
  modoFijar: boolean;
  bottomPadding?: number;
  onSelect: (numero: string) => void;
  onDeselect: () => void;
  onFijarPunto: (lat: number, lng: number) => void;
}

const CENTRO_MX: [number, number] = [23.6345, -102.5528];
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const DARK_TILE_CLASSES = ["brightness-90", "invert", "hue-rotate-180", "contrast-95"];

/** Below zoom 12, all price capsules & permanent tooltips collapse to clean dots (Soft Reset). */
const ZOOM_SOFT_RESET = 12;
/** Target street-level zoom when clicking "Mi GPS" or placing a reference pin. */
const ZOOM_GPS_CLOSE = 16;

const HEX_CATEGORIA: Record<"light" | "dark", Record<Categoria, string>> = {
  light: {
    Barato: "#3e6b40",
    Promedio: "#b07f2e",
    Caro: "#a84028",
  },
  dark: {
    Barato: "#588b4c",
    Promedio: "#b88632",
    Caro: "#bd583e",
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
  destacado: boolean,
  prefijo: string,
): L.DivIcon {
  const texto = `$${precio.toFixed(2)}`;
  const badge = prefijo ? `<span aria-hidden="true">${prefijo}</span>` : "";
  const ring = destacado
    ? `box-shadow:0 0 0 4px ${bgHex}45, 0 4px 12px rgba(20,16,12,0.38);`
    : "";
  const cls = destacado ? "gas-pin-capsule gas-pin-capsule--active" : "gas-pin-capsule";

  return L.divIcon({
    html: `<div class="${cls}" style="background:${bgHex};color:#ffffff;${ring}">${badge}${texto}</div>`,
    className: "",
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function iconoPunto(hex: string, activo: boolean): L.DivIcon {
  const sz = activo ? 16 : 12;
  const ring = activo
    ? `0 0 0 3px ${hex}45, 0 2px 6px rgba(0,0,0,0.3)`
    : "0 1px 3px rgba(0,0,0,0.25)";
  return L.divIcon({
    html: `<div class="gas-pin-dot ${activo ? "gas-pin-dot--active" : ""}" style="width:${sz}px;height:${sz}px;background:${hex};box-shadow:${ring}"></div>`,
    className: "",
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
  });
}

function centrarConOffset(
  map: L.Map,
  lat: number,
  lng: number,
  zoom: number,
  bottomPadding: number,
  usarFly = false,
) {
  let destino: L.LatLngExpression = [lat, lng];
  if (bottomPadding > 60) {
    const targetPt = map.project([lat, lng], zoom);
    const offsetPt = L.point(targetPt.x, targetPt.y + bottomPadding * 0.3);
    destino = map.unproject(offsetPt, zoom);
  }
  if (usarFly) {
    map.flyTo(destino, zoom, { animate: true, duration: 0.6 });
  } else {
    map.setView(destino, zoom, { animate: true, duration: 0.4 });
  }
}

/**
 * Native Preact + Leaflet cartographic canvas featuring:
 * - Street-level zoom-in (level 16) on "Mi GPS" / reference point placement
 * - Automatic Zoom-Out Soft Reset (`zoom < 12` collapses all capsules/labels into simple dots)
 * - Visual proximity radius highlighting (`dentroRadio` primary vs out-of-radius secondary)
 * - Multi-station manual comparison badges (`#1`, `#2`, ...)
 */
export default function StationMap({
  estaciones,
  seleccionadoNumero,
  comparadasNumeros = [],
  hoveredNumero = null,
  filtroCategoria,
  modoCerca = false,
  radioKm = 2,
  punto,
  modoFijar,
  bottomPadding = 28,
  onSelect,
  onDeselect,
  onFijarPunto,
}: Props) {
  const contenedorRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const pinLayerRef = useRef<L.LayerGroup | null>(null);
  const prevBoundsKeyRef = useRef<string>("");
  const lastZoomTsRef = useRef<number>(0);
  const [zoomActual, setZoomActual] = useState(12);

  const callbacksRef = useRef({ modoFijar, onSelect, onDeselect, onFijarPunto });
  callbacksRef.current = { modoFijar, onSelect, onDeselect, onFijarPunto };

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

    map.on("click", (ev: L.LeafletMouseEvent) => {
      const cb = callbacksRef.current;
      if (cb.modoFijar) cb.onFijarPunto(ev.latlng.lat, ev.latlng.lng);
      else cb.onDeselect();
    });

    map.on("zoomend", () => {
      const z = map.getZoom();
      setZoomActual(z);
      // Soft Reset: close any open hover tooltips when zooming out below threshold
      if (z < ZOOM_SOFT_RESET) {
        markersLayer.eachLayer((l) => {
          l.closeTooltip();
        });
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

  // 4. Fit bounds when municipality changes (unless a fresh GPS zoom just fired)
  const boundsKey = estaciones.map((e) => e.numero).join(",");
  useEffect(() => {
    const map = mapRef.current;
    if (!map || estaciones.length === 0) return;
    if (prevBoundsKeyRef.current === boundsKey) return;
    prevBoundsKeyRef.current = boundsKey;

    const gpsReciente =
      punto?.zoomTs != null && Date.now() - punto.zoomTs < 5000;
    if (gpsReciente && punto) {
      lastZoomTsRef.current = punto.zoomTs!;
      centrarConOffset(map, punto.lat, punto.lng, ZOOM_GPS_CLOSE, bottomPadding, false);
      setZoomActual(ZOOM_GPS_CLOSE);
      return;
    }

    const bounds = L.latLngBounds(
      estaciones.map((e) => [e.lat, e.lng] as [number, number]),
    );
    map.fitBounds(bounds, {
      paddingTopLeft: [28, 64],
      paddingBottomRight: [28, Math.max(32, bottomPadding)],
      maxZoom: 15,
    });
    setZoomActual(map.getZoom());
  }, [boundsKey, estaciones, bottomPadding, punto]);

  // 5. Render station markers with Zoom < 12 Soft Reset + Proximity Dimming + Compare Badges
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const paleta = HEX_CATEGORIA[tema];
    const colapsarPorZoomOut = zoomActual < ZOOM_SOFT_RESET;
    const mostrarTodasCapsulas =
      !colapsarPorZoomOut && (zoomActual >= 14 || estaciones.length <= 18);

    const setComparadas = new Map<string, number>();
    comparadasNumeros.forEach((num, idx) => setComparadas.set(num, idx + 1));

    for (const e of estaciones) {
      const sel = e.numero === seleccionadoNumero;
      const compIdx = setComparadas.get(e.numero);
      const esComp = compIdx != null;
      const hov = e.numero === hoveredNumero;
      const pasaCat = filtroCategoria === null || e.categoria === filtroCategoria;
      const secundariaPorRadio =
        modoCerca && punto != null && e.dentroRadio === false && !sel && !esComp;

      const esTop =
        modoCerca && punto != null
          ? e.dentroRadio === true && (e.rankPrecio ?? 999) <= 8
          : (e.rankPrecio ?? 999) <= 5;

      // Soft Reset: below zoom 12, ALL capsules collapse into clean dots to avoid label overlap
      const usarCapsula =
        !colapsarPorZoomOut &&
        pasaCat &&
        (sel || esComp || hov || esTop || mostrarTodasCapsulas);

      const bgColor = sel || esComp ? BRAND_SELECTED : paleta[e.categoria];
      const prefijo = esComp
        ? `#${compIdx} `
        : e.rankPrecio === 1
          ? "★"
          : "";

      const icon = usarCapsula
        ? iconoCapsula(e.precio, bgColor, sel || esComp || hov, prefijo)
        : iconoPunto(bgColor, sel || esComp || hov);

      const zOffset = sel
        ? 1000
        : esComp
          ? 920
          : hov
            ? 850
            : e.rankPrecio === 1
              ? 600
              : esTop
                ? 400
                : 0;

      const opacity = !pasaCat ? 0.14 : secundariaPorRadio ? 0.42 : 1;

      const marker = L.marker([e.lat, e.lng], {
        icon,
        opacity,
        interactive: pasaCat,
        zIndexOffset: zOffset,
      });

      marker.bindTooltip(
        `<strong>${escapeHtml(e.nombre)}</strong><br/>${escapeHtml(
          formatearPesos(e.precio),
        )} · ${e.categoria}`,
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
    comparadasNumeros,
    hoveredNumero,
    filtroCategoria,
    modoCerca,
    punto,
    tema,
    zoomActual,
  ]);

  // 6. Smoothly pan/zoom to selected station
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !seleccionadoNumero) return;
    const target = estaciones.find((x) => x.numero === seleccionadoNumero);
    if (!target) return;

    const nextZoom = Math.max(map.getZoom(), 14);
    centrarConOffset(map, target.lat, target.lng, nextZoom, bottomPadding, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccionadoNumero]);

  // 7. Execute explicit street-level zoom-in (level 16) when "Mi GPS" or "Fijar punto" fires
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !punto?.zoomTs) return;
    if (lastZoomTsRef.current === punto.zoomTs) return;
    lastZoomTsRef.current = punto.zoomTs;

    centrarConOffset(map, punto.lat, punto.lng, ZOOM_GPS_CLOSE, bottomPadding, true);
    setZoomActual(ZOOM_GPS_CLOSE);
  }, [punto, bottomPadding]);

  // 8. Render user GPS or manual reference pin + active proximity radius circle
  useEffect(() => {
    const layer = pinLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!punto) return;

    const colorFill = punto.manual ? "#7a2492" : "#0071e3";
    L.circle([punto.lat, punto.lng], {
      radius: radioKm * 1000,
      color: colorFill,
      weight: 1.5,
      dashArray: "6 4",
      fillColor: colorFill,
      fillOpacity: 0.06,
      interactive: false,
    }).addTo(layer);

    const dot = L.circleMarker([punto.lat, punto.lng], {
      radius: 8,
      color: "#ffffff",
      weight: 3,
      fillColor: colorFill,
      fillOpacity: 1,
    });

    // Collapse permanent GPS tooltip on zoom-out (< 12) too
    dot.bindTooltip(punto.manual ? "Tu punto" : "Tu ubicación", {
      permanent: zoomActual >= ZOOM_SOFT_RESET,
      direction: "top",
    });

    dot.addTo(layer);
  }, [punto, radioKm, zoomActual]);

  return (
    <div
      ref={contenedorRef}
      className="isolate size-full min-h-[360px] overflow-hidden rounded-[var(--radius-card)] border border-sand-200"
    />
  );
}
