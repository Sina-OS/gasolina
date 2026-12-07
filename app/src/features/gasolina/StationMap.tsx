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
  rankPrecio?: number; // 1 = la más barata del municipio
}

interface Props {
  estaciones: MarcadorEstacion[];
  seleccionadoNumero: string | null;
  hoveredNumero?: string | null;
  filtroCategoria: Categoria | null;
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
  esLider: boolean,
): L.DivIcon {
  const texto = `$${precio.toFixed(2)}`;
  const estrella = esLider ? `<span aria-hidden="true">★</span>` : "";
  const ring = destacado ? `box-shadow:0 0 0 4px ${bgHex}45, 0 4px 12px rgba(20,16,12,0.38);` : "";
  const cls = destacado ? "gas-pin-capsule gas-pin-capsule--active" : "gas-pin-capsule";

  return L.divIcon({
    html: `<div class="${cls}" style="background:${bgHex};color:#ffffff;${ring}">${estrella}${texto}</div>`,
    className: "",
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function iconoPunto(hex: string, hovered: boolean): L.DivIcon {
  const sz = hovered ? 18 : 13;
  const ring = hovered ? `0 0 0 4px ${hex}40, 0 2px 6px rgba(0,0,0,0.3)` : "0 1px 3px rgba(0,0,0,0.25)";
  return L.divIcon({
    html: `<div class="gas-pin-dot ${hovered ? "gas-pin-dot--active" : ""}" style="width:${sz}px;height:${sz}px;background:${hex};box-shadow:${ring}"></div>`,
    className: "",
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
  });
}

/**
 * Native Preact + Leaflet cartographic canvas featuring zoom-adaptive
 * price capsules (`$22.89 ★`), desktop hover synchronization, and bottom-sheet offset awareness.
 */
export default function StationMap({
  estaciones,
  seleccionadoNumero,
  hoveredNumero = null,
  filtroCategoria,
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
      setZoomActual(map.getZoom());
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

  // 4. Fit bounds ONLY when the municipality's station set changes
  const boundsKey = estaciones.map((e) => e.numero).join(",");
  useEffect(() => {
    const map = mapRef.current;
    if (!map || estaciones.length === 0) return;
    if (prevBoundsKeyRef.current === boundsKey) return;
    prevBoundsKeyRef.current = boundsKey;

    const bounds = L.latLngBounds(estaciones.map((e) => [e.lat, e.lng] as [number, number]));
    map.fitBounds(bounds, {
      paddingTopLeft: [28, 52],
      paddingBottomRight: [28, Math.max(32, bottomPadding)],
      maxZoom: 15,
    });
    setZoomActual(map.getZoom());
  }, [boundsKey, estaciones, bottomPadding]);

  // 5. Render station markers (capsules for Top 5 / zoomed-in / selected / hovered; crisp dots otherwise)
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const paleta = HEX_CATEGORIA[tema];
    const mostrarTodasCapsulas = zoomActual >= 14 || estaciones.length <= 18;

    for (const e of estaciones) {
      const sel = e.numero === seleccionadoNumero;
      const hov = e.numero === hoveredNumero;
      const activo = filtroCategoria === null || e.categoria === filtroCategoria;
      const esTop = (e.rankPrecio ?? 999) <= 5;
      const usarCapsula =
        activo && (sel || hov || esTop || mostrarTodasCapsulas);

      const bgColor = sel ? BRAND_SELECTED : paleta[e.categoria];
      const icon = usarCapsula
        ? iconoCapsula(e.precio, bgColor, sel || hov, e.rankPrecio === 1)
        : iconoPunto(paleta[e.categoria], hov);

      const zOffset = sel
        ? 1000
        : hov
          ? 850
          : e.rankPrecio === 1
            ? 600
            : esTop
              ? 400
              : 0;

      const marker = L.marker([e.lat, e.lng], {
        icon,
        opacity: activo ? 1 : 0.16,
        interactive: activo,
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
  }, [estaciones, seleccionadoNumero, hoveredNumero, filtroCategoria, tema, zoomActual]);

  // 6. Smoothly pan/zoom to selected station while respecting bottom sheet inset on mobile
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !seleccionadoNumero) return;
    const target = estaciones.find((x) => x.numero === seleccionadoNumero);
    if (!target) return;

    const nextZoom = Math.max(map.getZoom(), 14);
    if (bottomPadding > 60) {
      const targetPoint = map.project([target.lat, target.lng], nextZoom);
      const offsetPoint = L.point(targetPoint.x, targetPoint.y + bottomPadding * 0.32);
      const offsetLatLng = map.unproject(offsetPoint, nextZoom);
      map.setView(offsetLatLng, nextZoom, { animate: true, duration: 0.4 });
    } else {
      map.setView([target.lat, target.lng], nextZoom, {
        animate: true,
        duration: 0.4,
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
      fillOpacity: 0.06,
      interactive: false,
    }).addTo(layer);

    L.circleMarker([punto.lat, punto.lng], {
      radius: 8,
      color: "#ffffff",
      weight: 3,
      fillColor: colorFill,
      fillOpacity: 1,
    })
      .bindTooltip(punto.manual ? "Tu punto" : "Tu ubicación", {
        permanent: true,
        direction: "top",
      })
      .addTo(layer);
  }, [punto]);

  return (
    <div
      ref={contenedorRef}
      className="isolate size-full min-h-[360px] overflow-hidden rounded-[var(--radius-card)] border border-sand-200"
    />
  );
}
