import { formatearPesos } from "@/lib/format";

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

  /** Secondary Reference (Bottom): Cheapest station in active radius (or municipality fallback). */
  barataNombre: string;
  barataPrecio: number;
  etiquetaBarata: string;
  onEnfocarBarata?: () => void;
}

export function FuelCalculator({
  tipo,
  monto,
  onTipo,
  onMonto,
  focoNombre,
  focoPrecio,
  tieneSeleccionManual,
  barataNombre,
  barataPrecio,
  etiquetaBarata,
  onEnfocarBarata,
}: Props) {
  const m = monto > 0 ? monto : tipo === "litros" ? 40 : 500;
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
    textoDiferencia = "✓ Estás viendo la opción más económica";
  } else if (tipo === "litros") {
    const diffMxn = Math.abs(costoFoco - costoBarata);
    const pct = ((diffMxn / costoFoco) * 100).toFixed(1);
    if (focoEsMasCara) {
      textoDiferencia = `Ahorras ${formatearPesos(diffMxn)} (${pct}%) cargando en la más barata`;
      textoMensual = `${formatearPesos(diffMxn * 4)}/mes cargando 4 veces`;
    } else {
      textoDiferencia = `${formatearPesos(diffMxn)} menos que la referencia de tu radio`;
    }
  } else {
    const diffLitros = Math.abs(litrosBarata - litrosFoco);
    if (focoEsMasCara) {
      textoDiferencia = `Te rinde +${diffLitros.toFixed(2)} L más en la más barata`;
    } else {
      textoDiferencia = `Te rinde +${diffLitros.toFixed(2)} L más que la referencia de tu radio`;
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
        <h3 className="text-base font-semibold text-ink-900">Calculadora de tanque</h3>
        <span className="tabular text-xs font-medium text-ink-500">
          {tipo === "litros" ? `${m} L` : `$${m}`}
        </span>
      </div>

      <div className="mt-2.5 flex gap-1 rounded-xl bg-sand-100 p-1">
        <button
          type="button"
          className={tab(tipo === "litros")}
          onClick={() => onTipo("litros")}
        >
          Por litros
        </button>
        <button
          type="button"
          className={tab(tipo === "pesos")}
          onClick={() => onTipo("pesos")}
        >
          Por pesos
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
              onClick={() => onMonto(p)}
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
          {tipo === "litros" ? "Cantidad en litros" : "Monto en pesos"}
        </span>
        <div className="flex items-center gap-2 rounded-xl border border-sand-300 bg-surface px-3 py-1.5 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20">
          <span className="text-xs font-medium text-ink-500">
            {tipo === "litros" ? "Litros" : "MXN $"}
          </span>
          <input
            type="number"
            inputMode="decimal"
            name="monto-carga"
            autoComplete="off"
            min={0}
            value={monto || ""}
            placeholder={tipo === "litros" ? "40…" : "500…"}
            onInput={(e) => onMonto(parseFloat(e.currentTarget.value) || 0)}
            className="tabular w-full bg-transparent text-right text-base font-semibold text-ink-900 focus:outline-none sm:text-sm"
          />
        </div>
      </label>

      {/* PROTAGONIST (TOP): Selected Station Tank Cost */}
      <div className="mt-3.5 rounded-2xl border border-sand-200 bg-sand-50 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300">
            {tieneSeleccionManual ? "Estación seleccionada" : `Referencia · ${etiquetaBarata}`}
          </span>
          <span className="tabular text-xs font-semibold text-ink-700">
            {formatearPesos(focoPrecio)}/L
          </span>
        </div>
        <p className="tabular mt-1 text-3xl font-bold tracking-tight text-ink-900">
          {valorProtagonista}
        </p>
        <p className="mt-0.5 truncate text-xs font-medium text-ink-700">{focoNombre}</p>
      </div>

      {/* SECONDARY REFERENCE (BOTTOM): Cheapest Station & Savings Opportunity */}
      <button
        type="button"
        onClick={onEnfocarBarata}
        className="mt-2.5 block w-full rounded-xl border border-sand-200 bg-surface p-3 text-left transition-colors hover:border-price-low/50 hover:bg-sand-50/60"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-price-low">
            ★ {etiquetaBarata}
          </span>
          <span className="tabular text-sm font-bold text-ink-900">{valorBarata}</span>
        </div>
        <p className="mt-0.5 truncate text-xs text-ink-500">
          {barataNombre} ({formatearPesos(barataPrecio)}/L)
        </p>

        <p className="tabular mt-2 rounded-lg bg-price-low/10 px-2.5 py-1.5 text-xs font-semibold text-price-low">
          {textoDiferencia}
          {textoMensual && (
            <span className="mt-0.5 block font-normal opacity-90">{textoMensual}</span>
          )}
        </p>
      </button>
    </div>
  );
}
