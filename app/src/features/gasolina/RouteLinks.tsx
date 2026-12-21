import { urlsNavegacion } from "@/lib/geo";
import { useI18n } from "@/lib/i18n";
import { IconNavigation } from "@/components/ui/icons";

interface Props {
  lat: number;
  lng: number;
  nombre?: string;
  compacto?: boolean;
}

/**
 * Direct 1-tap universal route links for Google Maps, Waze, and Apple Maps.
 * Uses semantic `<a>` tags so iOS/Android launch native navigation apps directly.
 */
export function RouteLinks({ lat, lng, nombre, compacto = false }: Props) {
  const { t } = useI18n();
  const rutas = urlsNavegacion(lat, lng, nombre);

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t.routeLinksAria}>
      {rutas.map((r, idx) => {
        const esPrimario = idx === 0;
        return (
          <a
            key={r.id}
            href={r.href}
            target="_blank"
            rel="noopener noreferrer"
            className={[
              "inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-colors",
              compacto ? "px-3 py-1.5 text-xs" : "px-3.5 py-2 text-xs sm:text-sm",
              esPrimario
                ? "bg-brand-600 text-white hover:bg-brand-700"
                : "border border-sand-300 bg-surface text-ink-700 hover:bg-sand-100",
            ].join(" ")}
          >
            {esPrimario && <IconNavigation className="size-3.5" />}
            {compacto ? r.shortLabel : r.label}
          </a>
        );
      })}
    </div>
  );
}
