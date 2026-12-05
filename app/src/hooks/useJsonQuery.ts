import { useCallback, useEffect, useRef, useState } from "preact/hooks";

interface CacheEntry<T> {
  data: T;
  ts: number;
}

const _cache = new Map<string, CacheEntry<unknown>>();

interface QueryOptions<T> {
  key: string;
  fetcher: (signal: AbortSignal) => Promise<T>;
  enabled?: boolean;
  staleTime?: number;
}

export interface QueryResult<T> {
  data: T | undefined;
  error: unknown;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

/**
 * Lightweight cached JSON fetcher replacing `@tanstack/react-query` (~13 KB saved).
 */
export function useJsonQuery<T>({
  key,
  fetcher,
  enabled = true,
  staleTime = 5 * 60_000,
}: QueryOptions<T>): QueryResult<T> {
  const cached = enabled ? (_cache.get(key) as CacheEntry<T> | undefined) : undefined;
  const isFresh = !!cached && Date.now() - cached.ts < staleTime;

  const [data, setData] = useState<T | undefined>(cached?.data);
  const [error, setError] = useState<unknown>(null);
  const [isLoading, setIsLoading] = useState<boolean>(enabled && !isFresh);
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!enabled) {
      setData(undefined);
      setError(null);
      setIsLoading(false);
      return;
    }

    const hit = _cache.get(key) as CacheEntry<T> | undefined;
    if (hit && Date.now() - hit.ts < staleTime && nonce === 0) {
      setData(hit.data);
      setError(null);
      setIsLoading(false);
      return;
    }

    const ctrl = new AbortController();
    setIsLoading(true);
    setError(null);

    fetcherRef
      .current(ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        _cache.set(key, { data: res, ts: Date.now() });
        setData(res);
        setIsLoading(false);
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setError(err);
        setIsLoading(false);
      });

    return () => ctrl.abort();
  }, [key, enabled, staleTime, nonce]);

  const refetch = useCallback(() => {
    _cache.delete(key);
    setNonce((n) => n + 1);
  }, [key]);

  return {
    data,
    error,
    isLoading,
    isError: error != null,
    refetch,
  };
}
