export type Tema = "light" | "dark";

const KEY = "gasolina.theme";

export function temaGuardado(): Tema | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

export function temaInicial(): Tema {
  const guardado = temaGuardado();
  if (guardado) return guardado;
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function aplicarTema(t: Tema): void {
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", t === "dark");
    const meta = document.getElementById("meta-theme-color");
    if (meta) {
      meta.setAttribute("content", t === "dark" ? "#17130e" : "#fbf8f2");
    }
  }
}

export function guardarTema(t: Tema): void {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* Safari Private / storage blocked */
  }
}
