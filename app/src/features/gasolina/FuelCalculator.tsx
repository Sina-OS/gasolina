import { IconClose } from "@/components/ui/icons";
import {
  DEFAULT_CALC_LITROS,
  DEFAULT_CALC_PESOS,
  MAX_CALC_LITROS,
  MAX_CALC_PESOS,
} from "@/features/gasolina/useGasolinaState";
import { formatearPesos } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const PRESETS_LITROS = [20, 40, 60];
const PRESETS_PESOS = [300, 500, 800];

interface Props {
  tipo: "litros" | "pesos";
  monto: number;
  onTipo: (t: "litros" | "pesos") => void;
  onMonto: (n: number) => void;

  /** Protagonist (Top): Focused station — defaults to cheapest in radius until user taps a pin. */
  focoNombre: string;
  focoPrecio: number;
  tieneSeleccionManual: boolean;
  vistaActivaMapa?: "seleccionada" | "barata";
  onEnfocarSeleccionada?: () => void;

  /** Secondary Reference (Bottom): Cheapest station in active radius (or municipality fallback). */
  barataNombre: string;
  barataPrecio: number;
  etiquetaBarata: string;
  onEnfocarBarata?: () => void;

  /** Optional mobile sheet close callback rendered inline in the header without overlapping content. */
  onClose?: () => void;
}

export function FuelCalculator({
  tipo,
  monto,
  onTipo,
  onMonto,
  focoNombre,
  focoPrecio,
  tieneSeleccionManual,
  vistaActivaMapa = "seleccionada",
  onEnfocarSeleccionada,
  barataNombre,
  barataPrecio,
  etiquetaBarata,
  onEnfocarBarata,
  onClose,
}: Props) {
  const { t } = useI18n();
  const defaultMonto = tipo === "litros" ? DEFAULT_CALC_LITROS : DEFAULT_CALC_PESOS;
  const maxMonto = tipo === "litros" ? MAX_CALC_LITROS : MAX_CALC_PESOS;
  const m = monto > 0 ? Math.min(monto, maxMonto) : defaultMonto;
  const presets = tipo === "litros" ? PRESETS_LITROS : PRESETS_PESOS;

  const litrosFoco = tipo === "litros" ? m : m / focoPrecio;
  const costoFoco = tipo === "litros" ? m * focoPrecio : m;
  const valorProtagonista =
    tipo === "litros" ? formatearPesos(costoFoco) : `${litrosFoco.toFixed(2)} L`;

  const litrosBarata = tipo === "litros" ? m : m / barataPrecio;
  const costoBarata = tipo === "litros" ? m * barataPrecio : m;
  const valorBarata =
    tipo === "litros" ? formatearPesos(costoBarata) : `${litrosBarata.toFixed(2)} L`;

  const esMismaPrecio = Math.abs(focoPrecio - barataPrecio) < 0.005;
  const focoEsMasCara = focoPrecio > barataPrecio + 0.005;

  let textoDiferencia = "";
  let textoMensual: string | null = null;

  if (esMismaPrecio) {
    textoDiferencia = t.calcBestAlready;
  } else if (tipo === "litros") {
    const diffMxn = Math.abs(costoFoco - costoBarata);
    const pct = ((diffMxn / costoFoco) * 100).toFixed(1);
    if (focoEsMasCara) {
      textoDiferencia = t.calcSaveMxn(formatearPesos(diffMxn), pct);
      textoMensual = t.calcMonthly(formatearPesos(diffMxn * 4));
    } else {
      textoDiferencia = t.calcLessThanRef(formatearPesos(diffMxn));
    }
  } else {
    const diffLitros = Math.abs(litrosBarata - litrosFoco);
    if (focoEsMasCara) {
      textoDiferencia = t.calcMoreLitersBest(diffLitros.toFixed(2));
    } else {
      textoDiferencia = t.calcMoreLitersRef(diffLitros.toFixed(2));
    }
  }

  const tab = (activo: boolean) =>
    [
      "flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors",
      activo ? "bg-brand-600 text-white" : "text-ink-700 hover:bg-sand-100",
    ].join(" ");

  return (
    <div className="rounded-[var(--radius-card)] border border-sand-200 bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-ink-900">{t.calcTitle}</h3>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeCalcAria}
            className="grid size-7 shrink-0 place-items-center rounded-full border border-sand-200 bg-surface text-ink-500 hover:bg-sand-100 hover:text-ink-900"
          >
            <IconClose className="size-3.5" />
          </button>
        )}
      </div>

      <div className="mt-2.5 flex gap-1 rounded-xl bg-sand-100 p-1">
        <button
          type="button"
          className={tab(tipo === "litros")}
          onClick={() => onTipo("litros")}
        >
          {t.byLiters}
        </button>
        <button
          type="button"
          className={tab(tipo === "pesos")}
          onClick={() => onTipo("pesos")}
        >
          {t.byPesos}
        </button>
      </div>

      {/* Quick presets */}
      <div className="mt-2 flex items-center gap-1.5">
        {presets.map((p) => {
          const activo = m === p;
          return (
            <button
              key={p}
              type="button"
              onClick={() => onMonto(p === defaultMonto ? 0 : p)}
              className={[
                "tabular flex-1 rounded-xl border py-1.5 text-xs font-semibold transition-colors",
                activo
                  ? "border-brand-600 bg-brand-50 text-brand-700 dark:text-brand-200"
                  : "border-sand-200 bg-sand-50 text-ink-700 hover:bg-sand-100",
              ].join(" ")}
            >
              {tipo === "litros" ? `${p} L` : `$${p}`}
            </button>
          );
        })}
      </div>

      <label className="mt-2 block">
        <span className="sr-only">
          {tipo === "litros" ? t.litersSr : t.pesosSr}
        </span>
        <div className="flex items-center gap-2 rounded-xl border border-sand-300 bg-surface px-3 py-1.5 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20">
          <span className="text-xs font-medium text-ink-500">
            {tipo === "litros" ? t.litersLabel : "MXN $"}
          </span>
          <input
            type="number"
            inputMode="decimal"
            name="monto-carga"
            autoComplete="off"
            min={0}
            max={maxMonto}
            step="any"
            value={monto > 0 ? String(monto) : ""}
            placeholder={String(defaultMonto)}
            onKeyDown={(e) => {
              if (e.key === "-" || e.key === "+" || e.key === "e" || e.key === "E") {
                e.preventDefault();
              }
            }}
            onInput={(e) => {
              const raw = e.currentTarget.value;
              if (!raw) {
                onMonto(0);
                return;
              }
              const parsed = parseFloat(raw);
              if (Number.isNaN(parsed) || parsed < 0) {
                e.currentTarget.value = "";
                onMonto(0);
                return;
              }
              if (parsed > maxMonto) {
                e.currentTarget.value = String(maxMonto);
                onMonto(maxMonto);
                return;
              }
              const redondeado = Math.round(parsed * 100) / 100;
              if (parsed !== redondeado) {
                e.currentTarget.value = String(redondeado);
              }
              onMonto(redondeado);
            }}
            className="tabular w-full bg-transparent text-right text-base font-semibold text-ink-900 placeholder:text-ink-500/55 focus:outline-none sm:text-sm"
          />
        </div>
      </label>

      {/* PROTAGONIST (TOP): Selected Station Tank Cost — clickable to pan map back without losing context */}
      <button
        type="button"
        onClick={onEnfocarSeleccionada}
        className={[
          "mt-3.5 block w-full cursor-pointer rounded-2xl border bg-sand-50 p-3.5 text-left transition-colors",
          tieneSeleccionManual && vistaActivaMapa === "seleccionada"
            ? "border-brand-600/60 ring-2 ring-brand-600/15"
            : "border-sand-200 hover:border-brand-600/45",
        ].join(" ")}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300">
            {tieneSeleccionManual ? t.selectedStation : etiquetaBarata}
          </span>
          <span className="tabular text-xs font-semibold text-ink-700">
            {formatearPesos(focoPrecio)}/L
          </span>
        </div>
        <p className="tabular mt-1 text-3xl font-bold tracking-tight text-ink-900">
          {valorProtagonista}
        </p>
        <p className="mt-0.5 truncate text-xs font-medium text-ink-700">{focoNombre}</p>
      </button>

      {/* SECONDARY REFERENCE (BOTTOM): Cheapest Station & Savings Opportunity — non-destructive map preview */}
      <button
        type="button"
        onClick={onEnfocarBarata}
        className={[
          "mt-2.5 block w-full cursor-pointer rounded-xl border bg-surface p-3 text-left transition-colors",
          tieneSeleccionManual && vistaActivaMapa === "barata"
            ? "border-price-best ring-2 ring-price-best/20"
            : "border-sand-200 hover:border-price-best/60 hover:bg-sand-50/60",
        ].join(" ")}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-price-best">
            {etiquetaBarata}
          </span>
          <span className="tabular text-sm font-bold text-ink-900">{valorBarata}</span>
        </div>
        <p className="mt-0.5 truncate text-xs text-ink-500">
          {barataNombre} ({formatearPesos(barataPrecio)}/L)
        </p>

        <p className="tabular mt-2 rounded-lg bg-price-best/10 px-2.5 py-1.5 text-xs font-semibold text-price-best">
          {textoDiferencia}
          {textoMensual && (
            <span className="mt-0.5 block font-normal opacity-90">{textoMensual}</span>
          )}
        </p>
      </button>
    </div>
  );
}
