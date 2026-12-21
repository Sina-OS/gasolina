import { render } from "preact";

import { App } from "@/App";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { aplicarIdioma, I18nProvider, idiomaInicial } from "@/lib/i18n";
import { aplicarTema, temaInicial } from "@/lib/theme";
import "@/styles/index.css";

aplicarTema(temaInicial());
aplicarIdioma(idiomaInicial());

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element #root not found");

render(
  <I18nProvider>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </I18nProvider>,
  rootEl,
);
