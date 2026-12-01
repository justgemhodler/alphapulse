"use client";

import type { ReactNode } from "react";
import { AlertTriangle, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";
import type { AiAnalysisResponse, AiSignal } from "@/lib/aiTypes";
import { cn } from "@/lib/utils";

const SIGNAL_DOT: Record<AiSignal, string> = {
  positive: "bg-emerald-400",
  neutral: "bg-zinc-400",
  warning: "bg-amber-400",
  negative: "bg-red-400",
};

const VERDICT_STYLE: Record<AiSignal, string> = {
  positive: "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-200",
  neutral: "border-white/10 bg-white/[0.03] text-zinc-200",
  warning: "border-amber-500/25 bg-amber-500/[0.06] text-amber-200",
  negative: "border-red-500/25 bg-red-500/[0.06] text-red-200",
};

/**
 * OpenAI analysis card in the AlphaPulse violet style.
 * `fallback` renders the deterministic engine output when AI is unavailable.
 */
export function AiAnalysisCard({
  result,
  loading,
  error,
  onRetry,
  fallback,
  badge,
  title = "AI Analysis",
}: {
  result: AiAnalysisResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  fallback?: ReactNode;
  badge?: ReactNode;
  title?: string;
}) {
  const a = result?.analysis;

  return (
    <div className="relative overflow-hidden rounded-xl border border-violet-500/25 bg-gradient-to-br from-violet-500/[0.08] via-transparent to-purple-500/[0.04] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="size-4 text-violet-300" />
        <span className="text-sm font-medium text-white">{title}</span>
        {badge}
        <span className="ml-auto flex items-center gap-2 text-[10px] uppercase tracking-wider text-zinc-500">
          {result ? (
            <>
              <span className="rounded border border-violet-500/25 bg-violet-500/10 px-1.5 py-px font-mono normal-case tracking-normal text-violet-200">{result.model}</span>
              <span>{a?.confidence} confidence</span>
            </>
          ) : error ? (
            "AlphaPulse Engine"
          ) : (
            "OpenAI"
          )}
        </span>
      </div>

      {loading && (
        <div className="mt-3 space-y-2" aria-live="polite">
          <p className="flex items-center gap-2 text-xs text-zinc-400">
            <span className="pulse-dot" aria-hidden /> Analyzing on-chain and market data…
          </p>
          <div className="skeleton h-4 w-2/3" />
          <div className="skeleton h-3 w-full" />
          <div className="skeleton h-3 w-11/12" />
          <div className="skeleton h-3 w-4/6" />
          <div className="skeleton h-3 w-5/6" />
        </div>
      )}

      {!loading && error && (
        <div className="mt-3 space-y-3">
          <div className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/20 bg-amber-500/[0.05] px-3 py-2 text-xs text-amber-200">
            <span className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              AI analysis unavailable ({error}). Showing the rule-based engine instead.
            </span>
            <button type="button" onClick={onRetry} className="inline-flex shrink-0 items-center gap-1 font-medium text-amber-100 hover:text-white">
              <RefreshCw className="size-3" /> Retry
            </button>
          </div>
          {fallback}
        </div>
      )}

      {!loading && a && (
        <div className="mt-2 space-y-3">
          <p className="font-heading text-base leading-snug text-white">{a.headline}</p>
          <p className="text-sm leading-relaxed text-zinc-300">{a.summary}</p>
          <ul className="space-y-2.5 text-sm">
            {a.signals.map((row, i) => (
              <li key={`${row.title}-${i}`} className="flex gap-2.5">
                <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", SIGNAL_DOT[row.signal])} />
                <span className="text-zinc-300">
                  <span className="font-medium text-white">{row.title}: </span>
                  {row.text}
                </span>
              </li>
            ))}
          </ul>
          {a.keyRisks.length > 0 && (
            <div>
              <div className="stat-label mb-1.5 flex items-center gap-1.5">
                <ShieldAlert className="size-3.5" /> Key risks
              </div>
              <div className="flex flex-wrap gap-1.5">
                {a.keyRisks.map((r) => (
                  <span key={r} className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-xs text-zinc-300">
                    {r}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className={cn("rounded-lg border px-3 py-2 text-sm", VERDICT_STYLE[a.verdict.signal])}>
            <span className="font-medium">Verdict: </span>
            {a.verdict.text}
          </div>
          <p className="text-[11px] text-zinc-600">AI-generated from live CoinGecko &amp; on-chain data. Educational only — not financial advice.</p>
        </div>
      )}
    </div>
  );
}
