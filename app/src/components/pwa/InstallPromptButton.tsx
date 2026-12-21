import { useEffect, useState } from "preact/hooks";

import { useI18n } from "@/lib/i18n";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function esModoStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

function esIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent.toLowerCase();
  const isIos = /iphone|ipad|ipod/.test(ua);
  const isWebkit = /safari/.test(ua) && !/crios|fxios|edgios/.test(ua);
  return isIos && isWebkit;
}

/**
 * Install CTA for Android/Desktop (`beforeinstallprompt`) and iOS Safari
 * ("Share -> Add to Home Screen" popover). Automatically hides once installed.
 */
export function InstallPromptButton() {
  const { t } = useI18n();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [instalada, setInstalada] = useState(() => esModoStandalone());
  const [mostrarGuiaIos, setMostrarGuiaIos] = useState(false);
  const ios = esIosSafari();

  useEffect(() => {
    if (instalada) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalada(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [instalada]);

  if (instalada || (!deferred && !ios)) return null;

  async function instalar() {
    if (deferred) {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === "accepted") {
        setDeferred(null);
      }
      return;
    }
    if (ios) {
      setMostrarGuiaIos((v) => !v);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={instalar}
        className="rounded-full border border-brand-600/30 bg-brand-50 px-3.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 dark:text-brand-200"
      >
        {t.installApp}
      </button>

      {mostrarGuiaIos && (
        <div
          role="dialog"
          aria-label={t.iosInstallAria}
          className="absolute right-0 top-11 z-40 w-64 rounded-2xl border border-sand-200 bg-surface p-3.5 text-xs text-ink-700 shadow-[var(--shadow-card)]"
        >
          <p className="font-semibold text-ink-900">{t.iosInstallTitle}</p>
          <p className="mt-1 leading-relaxed">
            {t.iosInstallPrefix} <strong>{t.iosInstallShare}</strong>{" "}
            {t.iosInstallMid} <strong>{t.iosInstallAdd}</strong>.
          </p>
          <button
            type="button"
            onClick={() => setMostrarGuiaIos(false)}
            className="mt-2 font-semibold text-brand-600 hover:underline dark:text-brand-300"
          >
            {t.gotIt}
          </button>
        </div>
      )}
    </div>
  );
}
