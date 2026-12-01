"use client";

import { useEffect, useState } from "react";

/**
 * Fetches data whenever `key` changes (pass null to skip). Results are keyed, so switching
 * back to an earlier key re-fetches cleanly and stale responses are ignored.
 */
export function useKeyedData<T>(key: string | null, fetcher: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    fetcher(controller.signal)
      .then((data) => !controller.signal.aborted && setState({ key, data, error: null }))
      .catch((err: unknown) => !controller.signal.aborted && setState({ key, data: null, error: err instanceof Error ? err.message : "Request failed" }));
    return () => controller.abort();
    // The fetcher is intentionally keyed by `key` only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = state && state.key === key ? state : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading: !!key && !current };
}
