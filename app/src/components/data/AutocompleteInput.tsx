import type { JSX } from "preact";
import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";

import { capitalizar, normalizarBusqueda } from "@/lib/format";

export interface Opcion {
  value: string;
  label: string;
}

interface Props {
  label: string;
  placeholder: string;
  opciones: Opcion[];
  valorTexto: string;
  onSelect: (opcion: Opcion) => void;
  onClear?: () => void;
  disabled?: boolean;
  cargando?: boolean;
}

function filtrar(opciones: Opcion[], q: string): Opcion[] {
  const t = normalizarBusqueda(q);
  if (!t) return opciones;
  const prefix: Opcion[] = [];
  const contains: Opcion[] = [];
  for (const o of opciones) {
    const norm = normalizarBusqueda(o.label);
    if (norm.startsWith(t)) prefix.push(o);
    else if (norm.includes(t)) contains.push(o);
  }
  return [...prefix, ...contains];
}

/**
 * Accessible combobox with accent-insensitive filtering, blur restoration,
 * and one-tap clear button for mobile ergonomics.
 */
export function AutocompleteInput({
  label,
  placeholder,
  opciones,
  valorTexto,
  onSelect,
  onClear,
  disabled,
  cargando,
}: Props) {
  const [texto, setTexto] = useState(valorTexto);
  const [abierto, setAbierto] = useState(false);
  const [resaltado, setResaltado] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    setTexto(valorTexto);
  }, [valorTexto]);

  const filtradas = useMemo(
    () =>
      filtrar(
        opciones,
        normalizarBusqueda(texto) === normalizarBusqueda(valorTexto) ? "" : texto,
      ),
    [opciones, texto, valorTexto],
  );

  useEffect(() => {
    if (!abierto) return;
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setAbierto(false);
        // Restore committed value if user typed partial text without choosing
        setTexto(valorTexto);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [abierto, valorTexto]);

  function elegir(o: Opcion) {
    const etiqueta = capitalizar(o.label);
    setTexto(etiqueta);
    setAbierto(false);
    onSelect(o);
  }

  function limpiar() {
    setTexto("");
    setResaltado(0);
    onClear?.();
    setAbierto(true);
    inputRef.current?.focus();
  }

  function onKey(e: JSX.TargetedKeyboardEvent<HTMLInputElement>) {
    if (!abierto && (e.key === "ArrowDown" || e.key === "Enter")) {
      setAbierto(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setResaltado((i) => Math.min(i + 1, Math.max(filtradas.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setResaltado((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtradas[resaltado]) elegir(filtradas[resaltado]);
    } else if (e.key === "Escape") {
      setAbierto(false);
      setTexto(valorTexto);
    }
  }

  const mostrarLimpiar = !disabled && (texto.length > 0 || valorTexto.length > 0) && !!onClear;

  return (
    <div ref={wrapRef} className="relative">
      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-500">
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded={abierto}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          spellcheck={false}
          disabled={disabled}
          value={texto}
          placeholder={placeholder}
          onInput={(e) => {
            setTexto(e.currentTarget.value);
            setAbierto(true);
            setResaltado(0);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={onKey}
          className="w-full rounded-xl border border-sand-300 bg-surface py-2.5 pl-4 pr-9 text-ink-900 placeholder:text-ink-500/60 disabled:cursor-not-allowed disabled:bg-sand-100 disabled:text-ink-500"
        />
        {mostrarLimpiar && (
          <button
            type="button"
            onClick={limpiar}
            aria-label={`Limpiar ${label.toLowerCase()}`}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-500 hover:bg-sand-100 hover:text-ink-900"
          >
            ×
          </button>
        )}
      </div>
      {abierto && !disabled && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-sand-200 bg-surface py-1 shadow-[var(--shadow-card)]"
        >
          {cargando ? (
            <li className="px-4 py-2 text-sm text-ink-500">Cargando…</li>
          ) : filtradas.length === 0 ? (
            <li className="px-4 py-2 text-sm text-ink-500">Sin resultados</li>
          ) : (
            filtradas.map((o, i) => (
              <li
                key={o.value}
                role="option"
                aria-selected={i === resaltado}
                onMouseDown={(e) => {
                  e.preventDefault();
                  elegir(o);
                }}
                onMouseEnter={() => setResaltado(i)}
                className={[
                  "cursor-pointer px-4 py-2 text-sm",
                  i === resaltado
                    ? "bg-brand-50 text-brand-700 dark:bg-sand-200 dark:text-ink-900"
                    : "text-ink-700",
                ].join(" ")}
              >
                {capitalizar(o.label)}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
