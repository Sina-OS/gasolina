import { formatearFecha } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Fuente } from "@/lib/types";

interface Props {
  fuente?: Fuente;
  fecha: string | null;
}

/** Indica origen y fecha del dato; avisa (no bloquea) si la caché venció. */
export function FreshnessBadge({ fuente, fecha }: Props) {
  const { lang, t } = useI18n();
  const vencido = fuente === "cache_vencido";
  const fechaTexto = formatearFecha(fecha, lang);
  return (
    <div className="flex items-center gap-2 text-xs">
      <span
        className={[
          "inline-block size-2 rounded-full",
          vencido ? "bg-price-mid" : "bg-price-low",
        ].join(" ")}
        aria-hidden="true"
      />
      <span className={vencido ? "text-price-mid" : "text-ink-500"}>
        {vencido ? t.freshStale(fechaTexto) : t.freshLive(fechaTexto)}
      </span>
    </div>
  );
}
