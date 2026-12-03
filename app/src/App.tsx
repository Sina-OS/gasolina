import { SinaMark } from "@/components/layout/SinaMark";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import GasolinaPage from "@/features/gasolina/GasolinaPage";

export function App() {
  return (
    <div className="flex min-h-dvh flex-col bg-sand-50">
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
          <ThemeToggle />
        </div>
      </header>

      <main id="contenido" className="flex-1">
        <GasolinaPage />
      </main>

      <footer className="border-t border-sand-200 py-6 text-center text-xs text-ink-500">
        Open-source Mexican fuel tracker by{" "}
        <a
          href="https://github.com/Sina-OS/gasolina"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-ink-700 hover:underline"
        >
          Sina-OS
        </a>
        . Data sourced from CNE / CRE.
      </footer>
    </div>
  );
}
