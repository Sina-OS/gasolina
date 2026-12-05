import { render } from "preact";

import { App } from "@/App";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { aplicarTema, temaInicial } from "@/lib/theme";
import "@/styles/index.css";

aplicarTema(temaInicial());

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element #root not found");

render(
  <ThemeProvider>
    <App />
  </ThemeProvider>,
  rootEl,
);
