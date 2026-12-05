import { SinaMark } from "@/components/layout/SinaMark";
import { InstallPromptButton } from "@/components/pwa/InstallPromptButton";
import { OfflineBanner } from "@/components/pwa/OfflineBanner";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import GasolinaPage from "@/features/gasolina/GasolinaPage";

export function App() {
  return (
    <div className="flex min-h-dvh flex-col bg-sand-50">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-white"
      >
        Saltar al contenido
      </a>

      <OfflineBanner />

      <header className="glass sticky top-0 z-30 border-b border-sand-200">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <SinaMark className="size-8" />
            <span className="font-display text-lg font-semibold text-ink-900">
              Gasolina
            </span>
            <span className="rounded-full bg-sand-100 px-2 py-0.5 text-xs font-medium text-ink-500">
              Sina-OS
            </span>
          </div>
          <div className="flex items-center gap-2">
            <InstallPromptButton />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="contenido" className="flex-1">
        <GasolinaPage />
      </main>

      <footer className="border-t border-sand-200 py-6 text-center text-xs text-ink-500">
        Herramienta pública de código abierto por{" "}
        <a
          href="https://github.com/Sina-OS/gasolina"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-ink-700 hover:underline"
        >
          Sina-OS
        </a>{" "}
        · Datos diarios de CNE / CRE.
      </footer>
    </div>
  );
}
