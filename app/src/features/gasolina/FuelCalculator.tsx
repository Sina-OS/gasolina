import { formatearPesos } from "@/lib/format";

function FlechaSentido({ favorable }: { favorable: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden="true">
      <path
        d={favorable ? "M8 3v8m0 0l-3.5-3.5M8 11l3.5-3.5" : "M8 13V5m0 0L4.5 8.5M8 5l3.5 3.5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const PRESETS_LITROS = [20, 40, 60];
const PRESETS_PESOS = [300, 500, 800];

interface Props {
  tipo: "litros" | "pesos";
  monto: number;
  onTipo: (t: "litros" | "pesos") => void;
  onMonto: (n: number) => void;

  baseNombre: string;
  basePrecio: number;
  esBase: boolean;
  onResetBase: () => void;

  refNombre: string | null;
  refPrecio: number | null;
  refEsSeleccion: boolean;
}

export function FuelCalculator({
  tipo,
  monto,
  onTipo,
  onMonto,
  baseNombre,
  basePrecio,
  esBase,
  onResetBase,
  refNombre,
  refPrecio,
  refEsSeleccion,
}: Props) {
  const m = monto > 0 ? monto : tipo === "litros" ? 40 : 500;
  const litrosBase = tipo === "litros" ? m : m / basePrecio;
  const costoBase = tipo === "litros" ? m * basePrecio : m;
  const presets = tipo === "litros" ? PRESETS_LITROS : PRESETS_PESOS;

  let comp: {
    costo: string;
    delta: string;
    mensual: string | null;
    pct: string;
    favorable: boolean;
  } | null = null;

  if (refPrecio != null && refNombre != null && refPrecio !== basePrecio) {
    if (tipo === "litros") {
      const costoRef = m * refPrecio;
      const diff = costoRef - costoBase;
      comp = {
        costo: formatearPesos(costoRef),
        delta: formatearPesos(Math.abs(diff)),
        mensual: formatearPesos(Math.abs(diff) * 4),
        pct: `${Math.abs((diff / costoRef) * 100).toFixed(1)}%`,
        favorable: diff >= 0,
      };
    } else {
      const litrosRef = m / refPrecio;
      const extra = litrosBase - litrosRef;
      comp = {
        costo: `${litrosRef.toFixed(2)} L`,
        delta: `${Math.abs(extra).toFixed(2)} L`,
        mensual: `${(Math.abs(extra) * 4).toFixed(1)} L`,
        pct: `${Math.abs((extra / litrosRef) * 100).toFixed(1)}%`,
        favorable: extra >= 0,
      };
    }
  }

  const tab = (activo: boolean) =>
    [
      "flex-1 rounded-lg py-1.5 text-xs sm:text-sm font-semibold transition-colors",
      activo ? "bg-brand-600 text-white" : "text-ink-700 hover:bg-sand-100",
    ].join(" ");

  const valorBase =
    tipo === "litros" ? formatearPesos(costoBase) : `${litrosBase.toFixed(2)} L`;

  return (
    <div className="rounded-[var(--radius-card)] border border-sand-200 bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-ink-900">Calculadora de tanque</h3>
        <span className="text-xs text-ink-500">Impacto real en bolsillo</span>
      </div>

      <div className="mt-3 flex gap-1 rounded-xl bg-sand-100 p-1">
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

      {/* 1-tap presets so mobile users rarely need the keyboard */}
      <div className="mt-2.5 flex items-center gap-1.5">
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

      <label className="mt-2.5 block">
        <span className="sr-only">
          {tipo === "litros" ? "Cantidad en litros" : "Monto en pesos"}
        </span>
        <div className="flex items-center gap-2 rounded-xl border border-sand-300 bg-surface px-3 py-2 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20">
          <span className="text-sm font-medium text-ink-500">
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

      <div className="mt-3.5 rounded-xl bg-sand-50 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-price-low">
            {esBase ? "Tu estación base" : "En la más barata"}
          </span>
          {esBase && (
            <button
              type="button"
              onClick={onResetBase}
              className="text-xs font-semibold text-ink-500 hover:text-ink-900"
            >
              Restaurar mínima
            </button>
          )}
        </div>
        <p className="tabular mt-0.5 text-2xl font-bold text-ink-900">{valorBase}</p>
        <p className="truncate text-xs text-ink-500">{baseNombre}</p>
      </div>

      {comp && refNombre ? (
        <div className="mt-2.5 rounded-xl border border-sand-200 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-500">
              {refEsSeleccion ? "Vs. estación seleccionada" : "Vs. la más cara del municipio"}
            </span>
            <span className="tabular text-sm font-semibold text-ink-700">{comp.costo}</span>
          </div>
          <p className="truncate text-xs text-ink-500">{refNombre}</p>

          <div
            className={[
              "mt-2.5 rounded-lg px-2.5 py-2",
              comp.favorable ? "bg-price-low/10 text-price-low" : "bg-price-high/10 text-price-high",
            ].join(" ")}
          >
            <p className="tabular flex items-center gap-1.5 text-sm font-bold">
              <FlechaSentido favorable={comp.favorable} />
              {tipo === "litros"
                ? comp.favorable
                  ? `Te ahorras ${comp.delta} por carga (${comp.pct})`
                  : `Pagarías ${comp.delta} extra (${comp.pct})`
                : comp.favorable
                  ? `Te rinde ${comp.delta} más (${comp.pct})`
                  : `Te rinde ${comp.delta} menos (${comp.pct})`}
            </p>
            {comp.mensual && comp.favorable && (
              <p className="tabular mt-0.5 pl-5 text-xs opacity-90">
                Cargar 4 veces al mes = <strong>{comp.mensual}</strong> a tu favor
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="mt-2.5 text-xs text-ink-500">
          Toca cualquier estación en el mapa o la lista para comparar cuánto ahorras.
        </p>
      )}
    </div>
  );
}
