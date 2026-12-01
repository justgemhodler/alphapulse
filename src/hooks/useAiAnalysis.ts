"use client";

import { useEffect, useMemo, useState } from "react";
import type { AiAnalysisResponse, AiKind } from "@/lib/aiTypes";

/** Round numbers to 4 significant digits so tiny ticks don't bust the server cache. */
function roundDeep(value: unknown): unknown {
  if (typeof value === "number") return Number.isFinite(value) ? Number(value.toPrecision(4)) : null;
  if (Array.isArray(value)) return value.map(roundDeep);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, roundDeep(v)]));
  }
  return value;
}

type State = { key: string; result: AiAnalysisResponse | null; error: string | null };

/**
 * Requests an OpenAI analysis from /api/ai/analyze once `data` is available.
 * Pass `null` while inputs are still loading.
 */
export function useAiAnalysis(kind: AiKind, subject: string, data: Record<string, unknown> | null) {
  const [state, setState] = useState<State | null>(null);
  const [nonce, setNonce] = useState(0);

  const payload = useMemo(() => (data ? JSON.stringify({ kind, subject, data: roundDeep(data) }) : null), [kind, subject, data]);
  const key = payload ? `${payload}#${nonce}` : null;

  useEffect(() => {
    if (!payload || !key) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/ai/analyze", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: payload,
          signal: controller.signal,
        });
        const body = (await res.json()) as AiAnalysisResponse & { error?: string };
        if (controller.signal.aborted) return;
        if (!res.ok || body.error) setState({ key, result: null, error: body.error ?? `AI request failed (${res.status})` });
        else setState({ key, result: body, error: null });
      } catch (err) {
        if (controller.signal.aborted) return;
        setState({ key, result: null, error: err instanceof Error ? err.message : "AI request failed" });
      }
    })();
    return () => controller.abort();
  }, [payload, key]);

  const current = state && state.key === key ? state : null;
  return {
    result: current?.result ?? null,
    error: current?.error ?? null,
    loading: !!key && !current,
    retry: () => setNonce((n) => n + 1),
  };
}
