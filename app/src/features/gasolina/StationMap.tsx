import { useEffect, useRef } from "preact/hooks";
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
}

interface Props {
  estaciones: MarcadorEstacion[];
  seleccionadoNumero: string | null;
  filtroCategoria: Categoria | null;
  punto: PuntoUsuario | null;
  modoFijar: boolean;
  onSelect: (numero: string) => void;
  onDeselect: () => void;
  onFijarPunto: (lat: number, lng: number) => void;
}

const CENTRO_MX: [number, number] = [23.6345, -102.5528];
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const DARK_TILE_CLASSES = ["brightness-90", "invert", "hue-rotate-180", "contrast-95"];

// Resolved hex colors per theme so CSS box-shadow alpha rings (`${hex}40`) are 100% valid CSS
const HEX_CATEGORIA: Record<"light" | "dark", Record<Categoria, string>> = {
  light: {
    Barato: "#4e7a4f",
    Promedio: "#bb8a38",
    Caro: "#b0472f",
  },
  dark: {
    Barato: "#78a768",
    Promedio: "#cc9a45",
    Caro: "#d06a50",
  },
};

const _iconos = new Map<string, L.DivIcon>();

function iconoPunto(hex: string, seleccionado: boolean): L.DivIcon {
  const clave = `${hex}|${seleccionado}`;
  const cacheado = _iconos.get(clave);
  if (cacheado) return cacheado;

  const sz = seleccionado ? 30 : 15;
  const bw = seleccionado ? 3 : 2;
  const sh = seleccionado
    ? `0 0 0 5px ${hex}40, 0 2px 8px rgba(0,0,0,0.32)`
    : "0 1px 3px rgba(0,0,0,0.22)";
  const icono = L.divIcon({
    html: `<div style="width:${sz}px;height:${sz}px;background:${hex};border-radius:50%;border:${bw}px solid #ffffff;box-shadow:${sh}"></div>`,
    className: "",
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
  });
  _iconos.set(clave, icono);
  return icono;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Direct native Leaflet map component (replaces `react-leaflet` for Preact).
 */
export default function StationMap({
  estaciones,
  seleccionadoNumero,
  filtroCategoria,
  punto,
  modoFijar,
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

  // Latest callbacks in refs so map event handlers never go stale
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
      zoomControl: true,
    });

    const tile = L.tileLayer(TILE_URL, {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    const pinLayer = L.layerGroup().addTo(map);

    map.on("click", (ev: L.LeafletMouseEvent) => {
      const cb = callbacksRef.current;
      if (cb.modoFijar) cb.onFijarPunto(ev.latlng.lat, ev.latlng.lng);
      else cb.onDeselect();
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

  // 2. Sync dark-mode CSS filter on the tile container without recreating tiles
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

  // 4. Fit bounds ONLY when the municipality's station set changes
  const boundsKey = estaciones.map((e) => e.numero).join(",");
  useEffect(() => {
    const map = mapRef.current;
    if (!map || estaciones.length === 0) return;
    if (prevBoundsKeyRef.current === boundsKey) return;
    prevBoundsKeyRef.current = boundsKey;

    const bounds = L.latLngBounds(estaciones.map((e) => [e.lat, e.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
  }, [boundsKey, estaciones]);

  // 5. Render station markers
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const paleta = HEX_CATEGORIA[tema];
    for (const e of estaciones) {
      const sel = e.numero === seleccionadoNumero;
      const activo = filtroCategoria === null || e.categoria === filtroCategoria;
      const marker = L.marker([e.lat, e.lng], {
        icon: iconoPunto(paleta[e.categoria], sel),
        opacity: activo ? 1 : 0.18,
        interactive: activo,
        zIndexOffset: sel ? 999 : 0,
      });

      marker.bindTooltip(
        `<strong>${escapeHtml(e.nombre)}</strong><br/>${escapeHtml(
          formatearPesos(e.precio),
        )} · ${e.categoria}`,
        { direction: "top", offset: [0, -8] },
      );

      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        callbacksRef.current.onSelect(e.numero);
      });

      marker.addTo(layer);
    }
  }, [estaciones, seleccionadoNumero, filtroCategoria, tema]);

  // 6. Center on selected station
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !seleccionadoNumero) return;
    const target = estaciones.find((x) => x.numero === seleccionadoNumero);
    if (target) {
      map.setView([target.lat, target.lng], Math.max(map.getZoom(), 15), {
        animate: true,
        duration: 0.45,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccionadoNumero]);

  // 7. Render user GPS or manual reference pin (+ 2 km radius circle)
  useEffect(() => {
    const layer = pinLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!punto) return;

    const colorFill = punto.manual ? "#7a2492" : "#0071e3";
    L.circle([punto.lat, punto.lng], {
      radius: 2000,
      color: colorFill,
      weight: 1.5,
      dashArray: "6 4",
      fillColor: colorFill,
      fillOpacity: 0.05,
      interactive: false,
    }).addTo(layer);

    L.circleMarker([punto.lat, punto.lng], {
      radius: 8,
      color: "#ffffff",
      weight: 3,
      fillColor: colorFill,
      fillOpacity: 1,
    })
      .bindTooltip(punto.manual ? "Tu punto de referencia" : "Tu ubicación", {
        permanent: true,
        direction: "top",
      })
      .addTo(layer);
  }, [punto]);

  return (
    <div
      ref={contenedorRef}
      className="isolate size-full min-h-[420px] overflow-hidden rounded-[var(--radius-card)] border border-sand-200"
    />
  );
}
