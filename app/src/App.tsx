import { SinaMark } from "@/components/layout/SinaMark";
import { InstallPromptButton } from "@/components/pwa/InstallPromptButton";
import { OfflineBanner } from "@/components/pwa/OfflineBanner";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import GasolinaPage from "@/features/gasolina/GasolinaPage";
import { LanguageToggle, useI18n } from "@/lib/i18n";

export function App() {
  const { t } = useI18n();

  return (
    <div className="flex min-h-dvh w-full max-w-[100vw] flex-col overflow-x-clip bg-sand-50">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-white"
      >
        {t.skipToContent}
      </a>

      <OfflineBanner />

      <header className="glass sticky top-0 z-30 border-b border-sand-200/90">
        <div className="mx-auto flex h-13 max-w-[1440px] items-center justify-between gap-2 px-3 sm:h-14 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <SinaMark className="size-7 shrink-0 sm:size-8" />
            <span
              translate={false}
              className="font-display text-base font-semibold text-ink-900 sm:text-lg"
            >
              Gasolina
            </span>
            <span
              translate={false}
              className="hidden rounded-full bg-sand-100 px-2 py-0.5 text-[11px] font-medium text-ink-500 xs:inline-block sm:inline-block"
            >
              Sina-OS
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <InstallPromptButton />
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="contenido" className="min-w-0 flex-1">
        <GasolinaPage />
      </main>

      <footer className="hidden border-t border-sand-200 py-4 text-center text-xs text-ink-500 lg:block">
        {t.footerPrefix}{" "}
        <a
          href="https://github.com/Sina-OS/gasolina"
          target="_blank"
          rel="noreferrer"
          translate={false}
          className="font-medium text-ink-700 hover:underline"
        >
          Sina-OS
        </a>{" "}
        · {t.footerSuffix}
      </footer>
    </div>
  );
}
