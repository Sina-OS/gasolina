import { useCallback, useEffect, useState } from "preact/hooks";

const URL_SYNC_EVENT = "gasolina:urlchange";

function leerSearchParams(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

/**
 * Lightweight reactive URL query-string hook replacing `react-router-dom`.
 */
export function useUrlParams(): [
  URLSearchParams,
  (next: Record<string, string> | URLSearchParams, opts?: { replace?: boolean }) => void,
] {
  const [params, setParamsState] = useState<URLSearchParams>(leerSearchParams);

  useEffect(() => {
    const sync = () => setParamsState(leerSearchParams());
    window.addEventListener("popstate", sync);
    window.addEventListener(URL_SYNC_EVENT, sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener(URL_SYNC_EVENT, sync);
    };
  }, []);

  const setParams = useCallback(
    (next: Record<string, string> | URLSearchParams, opts?: { replace?: boolean }) => {
      const search =
        next instanceof URLSearchParams
          ? next
          : new URLSearchParams(
              Object.entries(next).filter(([, v]) => v !== undefined && v !== ""),
            );
      const qs = search.toString();
      const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
      if (opts?.replace) {
        window.history.replaceState(null, "", url);
      } else {
        window.history.pushState(null, "", url);
      }
      window.dispatchEvent(new Event(URL_SYNC_EVENT));
    },
    [],
  );

  return [params, setParams];
}
