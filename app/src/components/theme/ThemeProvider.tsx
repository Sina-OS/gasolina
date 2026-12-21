import { createContext, type ComponentChildren } from "preact";
import { useCallback, useContext, useMemo, useState } from "preact/hooks";

import {
  aplicarTema,
  guardarTema,
  temaInicial,
  type Tema,
} from "@/lib/theme";
import { IconMoon, IconSun } from "@/components/ui/icons";
import { useI18n } from "@/lib/i18n";

interface ThemeContextValue {
  tema: Tema;
  alternar: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ComponentChildren }) {
  const [tema, setTema] = useState<Tema>(() => temaInicial());

  const alternar = useCallback(() => {
    setTema((prev) => {
      const next: Tema = prev === "dark" ? "light" : "dark";
      aplicarTema(next);
      guardarTema(next);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ tema, alternar }), [tema, alternar]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}

export function ThemeToggle() {
  const { tema, alternar } = useTheme();
  const { t } = useI18n();
  const esOscuro = tema === "dark";
  return (
    <button
      type="button"
      onClick={alternar}
      aria-label={esOscuro ? t.lightModeAria : t.darkModeAria}
      title={esOscuro ? t.lightModeTitle : t.darkModeTitle}
      className="grid size-9 place-items-center rounded-full border border-sand-300 bg-surface text-ink-700 hover:bg-sand-100"
    >
      {esOscuro ? <IconMoon className="size-5" /> : <IconSun className="size-5" />}
    </button>
  );
}
