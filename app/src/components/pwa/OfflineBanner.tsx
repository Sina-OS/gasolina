import { useEffect, useState } from "preact/hooks";

import { useI18n } from "@/lib/i18n";

/** Non-intrusive banner displayed when the device loses network connectivity. */
export function OfflineBanner() {
  const { t } = useI18n();
  const [online, setOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      className="border-b border-sand-300 bg-sand-100 px-4 py-2 text-center text-xs font-medium text-ink-700"
    >
      {t.offlineBanner}
    </div>
  );
}
