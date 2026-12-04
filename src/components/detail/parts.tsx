"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, CircleCheck, CircleHelp, CircleX, ExternalLink, Route, ScanSearch, ShieldCheck, TriangleAlert } from "lucide-react";
import type { PricePoint, SocialLink } from "@/lib/coingecko";
import type { CheckStatus, ContractRiskResult, RiskTier, Signal } from "@/lib/riskEngine";
import { changeColor, cn, formatPct, formatPrice, shortAddress } from "@/lib/utils";
import { CopyButton, RiskBadge, TierLabel, TokenAvatar } from "../ui";
import { PeriodTabs } from "../PeriodTabs";
import { PriceChart } from "../PriceChart";
import { SocialLinks } from "./SocialLinks";

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

/**
 * 3-column terminal grid. Mobile/tablet: chart → AI → metrics (stacked / 2-up).
 * Desktop (xl): metrics | chart | AI.
 */
export function DetailGrid({ left, center, right }: { left: ReactNode; center: ReactNode; right: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-12">
      <div className="order-3 min-w-0 space-y-5 xl:order-1 xl:col-span-3">{left}</div>
      <div className="order-1 min-w-0 md:col-span-2 xl:order-2 xl:col-span-5">
        <div className="space-y-5 xl:sticky xl:top-20">{center}</div>
      </div>
      <div className="order-2 min-w-0 xl:order-3 xl:col-span-4">
        <div className="space-y-5 xl:sticky xl:top-20">{right}</div>
      </div>
    </div>
  );
}

export function Panel({ title, icon, right, children, className, bodyClassName }: { title?: string; icon?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("card", className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-medium text-white">
            {icon}
            {title}
          </h2>
          {right}
        </div>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

export interface HeaderLink {
  label: string;
  href: string;
}

export function DetailHeader({
  backHref,
  backLabel,
  imageUrl,
  name,
  symbol,
  subtitle,
  pills,
  socials,
  tier,
  price,
  change24h,
  watchButton,
  links,
  loading,
}: {
  backHref: string;
  backLabel: string;
  imageUrl: string | null | undefined;
  name: string;
  symbol: string;
  subtitle?: ReactNode;
  pills?: ReactNode;
  socials?: SocialLink[];
  tier?: RiskTier | null;
  price: number | null;
  change24h: number | null;
  watchButton?: ReactNode;
  links: HeaderLink[];
  loading?: boolean;
}) {
  return (
    <header className="space-y-4">
      <Link href={backHref} className="inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-sm text-zinc-400 transition-colors hover:text-white">
        <ArrowLeft className="size-4" /> {backLabel}
      </Link>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <TokenAvatar src={imageUrl} symbol={symbol || "?"} size={56} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-2xl font-medium tracking-tight text-white sm:text-3xl">{name}</h1>
              <span className="font-mono text-sm uppercase text-zinc-500">{symbol}</span>
              {tier && <TierLabel tier={tier} />}
            </div>
            {subtitle && <div className="mt-0.5 text-sm text-zinc-500">{subtitle}</div>}
            {pills && <div className="mt-2 flex flex-wrap gap-1.5">{pills}</div>}
            {socials && socials.length > 0 && <SocialLinks socials={socials} className="mt-2.5" />}
          </div>
        </div>
        <div className="flex flex-col gap-3 lg:items-end">
          <div className="flex items-baseline gap-3">
            {loading && price === null ? (
              <div className="skeleton h-9 w-40" />
            ) : (
              <>
                <span className="font-mono text-3xl font-semibold tabular-nums text-white">{formatPrice(price)}</span>
                <span className={cn("font-mono text-base tabular-nums", changeColor(change24h))}>{formatPct(change24h)} 24h</span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {links.map((l) => (
              <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="btn-ghost">
                {l.label} <ExternalLink className="size-3.5" />
              </a>
            ))}
            {watchButton}
          </div>
        </div>
      </div>
    </header>
  );
}

export function Pill({ children, tone = "violet" }: { children: ReactNode; tone?: "violet" | "zinc" | "emerald" }) {
  const tones = {
    violet: "border-violet-500/25 bg-violet-500/[0.08] text-violet-200",
    zinc: "border-white/10 bg-white/[0.03] text-zinc-300",
    emerald: "border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-200",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium", tones[tone])}>{children}</span>;
}

/* ------------------------------------------------------------------ */
/* Metrics                                                             */
/* ------------------------------------------------------------------ */

export interface StatItem {
  label: string;
  value: ReactNode;
  className?: string;
}

export function StatGrid({ items, loading }: { items: StatItem[]; loading?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {items.map((it) => (
        <div key={it.label} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
          <div className="stat-label">{it.label}</div>
          {loading ? (
            <div className="skeleton mt-2 h-4 w-16" />
          ) : (
            <div className={cn("mt-1.5 font-mono text-sm font-semibold tabular-nums text-white", it.className)}>{it.value}</div>
          )}
        </div>
      ))}
    </div>
  );
}

export interface RiskFactorRow {
  label: string;
  points: number;
  max: number;
}

export function RiskBreakdown({ score, tier, factors, callouts }: { score: number; tier: RiskTier; factors: RiskFactorRow[]; callouts: Array<{ label: string; value: string }> }) {
  return (
    <Panel title="Risk Score Breakdown" right={<RiskBadge score={score} tier={tier} showLabel />}>
      <div className="space-y-2.5" data-risk-breakdown>
        {factors.map((f) => {
          const pct = f.max > 0 ? (f.points / f.max) * 100 : 0;
          return (
            <div key={f.label} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-xs">
              <span className="text-zinc-400">{f.label}</span>
              <span className="text-right font-mono text-zinc-300">
                {f.points}/{f.max}
              </span>
              <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div className={cn("h-full rounded-full", pct >= 66 ? "bg-red-400" : pct >= 33 ? "bg-amber-400" : "bg-emerald-400")} style={{ width: `${Math.max(pct, 3)}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      {callouts.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5 font-mono text-[11px] text-zinc-300" data-risk-callouts>
          {callouts.map((c) => (
            <span key={c.label} className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1">
              {c.label} <span className="text-white">{c.value}</span>
            </span>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function AddressList({ rows }: { rows: Array<{ label: string; value: string; href?: string }> }) {
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2">
          <div className="stat-label">{r.label}</div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="truncate font-mono text-xs text-zinc-300" title={r.value}>
              {shortAddress(r.value, 8)}
            </span>
            <span className="flex shrink-0 items-center">
              <CopyButton value={r.value} label={`Copy ${r.label.toLowerCase()}`} />
              {r.href && (
                <a href={r.href} target="_blank" rel="noreferrer" className="rounded-md p-1 text-zinc-500 hover:bg-white/5 hover:text-white" aria-label={`Open ${r.label} in explorer`}>
                  <ExternalLink className="size-3.5" />
                </a>
              )}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AboutText({ text, fallback }: { text: string; fallback?: string }) {
  const [expanded, setExpanded] = useState(false);
  const body = text || fallback || "";
  if (!body) return <p className="text-sm text-zinc-500">No description available.</p>;
  const long = body.length > 360;
  return (
    <div>
      <p className={cn("whitespace-pre-line text-sm leading-relaxed text-zinc-400", !expanded && long && "line-clamp-6")}>{body}</p>
      {long && (
        <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1.5 text-xs font-medium text-violet-300 hover:text-violet-200">
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
    </div>
  );
}

const SIGNAL_DOT: Record<Signal, string> = {
  positive: "bg-emerald-400",
  neutral: "bg-zinc-400",
  warning: "bg-amber-400",
  negative: "bg-red-400",
};

/** Rule-based engine bullets (AI fallback). */
export function SignalList({ headline, rows }: { headline: string; rows: Array<{ title: string; signal: Signal; text: string }> }) {
  return (
    <div className="space-y-2.5">
      <p className="font-heading text-base text-white">{headline}</p>
      <ul className="space-y-2.5 text-sm">
        {rows.map((row) => (
          <li key={row.title} className="flex gap-2.5">
            <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", SIGNAL_DOT[row.signal])} />
            <span className="text-zinc-300">
              <span className="font-medium text-white">{row.title}: </span>
              {row.text}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const CHECK_STYLE: Record<CheckStatus, { icon: typeof CircleCheck; className: string }> = {
  pass: { icon: CircleCheck, className: "text-emerald-400" },
  warn: { icon: TriangleAlert, className: "text-amber-400" },
  fail: { icon: CircleX, className: "text-red-400" },
  unknown: { icon: CircleHelp, className: "text-zinc-500" },
};

/** Contract-safety score with its pass / warn / fail checks. */
export function ContractSafetyPanel({ loading, result, footnote }: { loading: boolean; result: ContractRiskResult | null; footnote?: ReactNode }) {
  return (
    <Panel
      title="Contract Safety"
      icon={<ShieldCheck className="size-4 text-violet-300" />}
      right={result ? <RiskBadge score={result.score} tier={result.tier} showLabel /> : null}
    >
      {loading ? (
        <div className="space-y-2">
          <div className="skeleton h-4 w-full" />
          <div className="skeleton h-4 w-5/6" />
          <div className="skeleton h-4 w-4/6" />
        </div>
      ) : !result ? (
        <p className="text-sm text-zinc-500">Contract safety data unavailable right now.</p>
      ) : (
        <>
          <ul className="space-y-2.5 text-sm" data-contract-checks>
            {result.checks.map((c) => {
              const { icon: Icon, className } = CHECK_STYLE[c.status];
              return (
                <li key={c.label} className="flex gap-2.5">
                  <Icon className={cn("mt-0.5 size-4 shrink-0", className)} aria-label={c.status} />
                  <span className="text-zinc-300">
                    <span className="font-medium text-white">{c.label}: </span>
                    {c.detail}
                  </span>
                </li>
              );
            })}
          </ul>
          {result.critical.length > 0 && (
            <p className="mt-3 rounded-md border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-xs text-red-300">
              Critical flag: {result.critical.join(", ")}. Contract risk is raised to HIGH.
            </p>
          )}
          {footnote && <div className="mt-3 text-[11px] leading-relaxed text-zinc-500">{footnote}</div>}
        </>
      )}
    </Panel>
  );
}

export interface SlippageRow {
  label: string;
  /** Constant-product estimate on this pool, in percent. */
  estimate: number | null;
  /** Live best-route impact from Jupiter, in percent. */
  live: number | null;
  route: string[];
}

const impactColor = (v: number | null) => (v === null ? "text-zinc-500" : v > 5 ? "text-red-400" : v > 1 ? "text-amber-400" : "text-emerald-400");
const impactText = (v: number | null) => (v === null ? "—" : `${v < 0.01 ? "<0.01" : v.toFixed(2)}%`);

/** This pool's AMM price-impact estimate next to a live Jupiter best-route quote. */
export function SlippagePanel({ rows, loading, error }: { rows: SlippageRow[]; loading: boolean; error: string | null }) {
  const last = rows[rows.length - 1];
  return (
    <Panel title="Slippage: Estimate vs Live Route" icon={<Route className="size-4 text-violet-300" />}>
      <div className="overflow-hidden rounded-xl border border-white/[0.08]" data-slippage>
        <table className="w-full text-xs">
          <thead className="bg-white/[0.02] text-[10px] uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="px-3 py-2 text-left font-medium">USDC buy</th>
              <th className="px-3 py-2 text-right font-medium">This pool (est.)</th>
              <th className="px-3 py-2 text-right font-medium">Best route (live)</th>
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums">
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-white/[0.06]">
                <td className="px-3 py-2 text-zinc-300">{r.label}</td>
                <td className={cn("px-3 py-2 text-right font-semibold", impactColor(r.estimate))}>{impactText(r.estimate)}</td>
                <td className={cn("px-3 py-2 text-right font-semibold", impactColor(r.live))}>
                  {loading ? <span className="skeleton ml-auto inline-block h-3.5 w-12 align-middle" /> : impactText(r.live)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
        {error ? `Live quote unavailable (${error}). ` : last?.route.length ? `Live ${last.label} route: ${last.route.join(" → ")}. ` : ""}
        The estimate uses the constant-product formula on this pool&apos;s liquidity. The live quote is Jupiter&apos;s best route across all Solana DEXes, fetched when you open the page.
      </p>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Chart                                                               */
/* ------------------------------------------------------------------ */

export function ChartPanel<P extends string>({
  periods,
  period,
  onPeriod,
  periodLabel,
  points,
  loading,
  error,
  footer,
}: {
  periods: readonly P[];
  period: P;
  onPeriod: (p: P) => void;
  periodLabel: string;
  points: PricePoint[] | null;
  loading: boolean;
  error: string | null;
  footer?: ReactNode;
}) {
  const has = !!points && points.length > 1;
  const first = has ? points[0].price : null;
  const last = has ? points[points.length - 1].price : null;
  const change = first && last ? ((last - first) / first) * 100 : null;
  return (
    <section className="card" data-chart-panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-medium text-white">Price · {periodLabel}</h2>
          {change !== null && <span className={cn("font-mono text-sm tabular-nums", changeColor(change))}>{formatPct(change)}</span>}
        </div>
        <PeriodTabs periods={periods} value={period} onChange={onPeriod} />
      </div>
      <div className="p-4">
        {loading ? (
          <div className="skeleton h-[340px] w-full" />
        ) : has ? (
          <PriceChart points={points} periodLabel={periodLabel} height={340} />
        ) : (
          <div className="flex h-[340px] items-center justify-center text-center text-sm text-zinc-500">
            {error ? "Price history is rate-limited right now — try again in a moment." : "Not enough trading history for this period yet."}
          </div>
        )}
      </div>
      {footer && <div className="border-t border-white/[0.08] p-4">{footer}</div>}
    </section>
  );
}

export function SnapshotStrip({ items, scannerCta = true }: { items: Array<{ label: string; value: ReactNode; className?: string }>; scannerCta?: boolean }) {
  return (
    <div className="space-y-3" data-snapshot>
      <div className="stat-label">Market &amp; execution snapshot</div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {items.map((it) => (
          <div key={it.label} className="rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-zinc-500">{it.label}</div>
            <div className={cn("mt-1 font-mono text-sm font-semibold tabular-nums text-white", it.className)}>{it.value}</div>
          </div>
        ))}
      </div>
      {scannerCta && (
        <Link href="/scanner" className="flex items-center justify-between rounded-lg border border-violet-500/20 bg-violet-500/[0.06] px-3 py-2.5 text-sm text-violet-100 transition-colors hover:border-violet-500/40">
          <span className="flex items-center gap-2">
            <ScanSearch className="size-4 text-violet-300" /> Check your wallet&apos;s long-tail exposure
          </span>
          <span className="font-mono text-xs text-violet-300">Wallet Scanner →</span>
        </Link>
      )}
    </div>
  );
}

/** Period high/low from a series. */
export function rangeOf(points: PricePoint[] | null) {
  if (!points || points.length < 2) return { high: null, low: null };
  const prices = points.map((p) => p.price);
  return { high: Math.max(...prices), low: Math.min(...prices) };
}

/* ------------------------------------------------------------------ */
/* States                                                              */
/* ------------------------------------------------------------------ */

export function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="skeleton h-4 w-36" />
      <div className="flex items-center gap-4">
        <div className="skeleton size-14 rounded-full" />
        <div className="space-y-2">
          <div className="skeleton h-7 w-64" />
          <div className="skeleton h-4 w-40" />
        </div>
      </div>
      <DetailGrid
        left={<div className="skeleton h-[520px] w-full rounded-2xl" />}
        center={<div className="skeleton h-[460px] w-full rounded-2xl" />}
        right={<div className="skeleton h-[560px] w-full rounded-2xl" />}
      />
    </div>
  );
}

export function DetailError({ title, message, backHref, backLabel, onRetry }: { title: string; message: string; backHref: string; backLabel: string; onRetry?: () => void }) {
  return (
    <div className="card mx-auto mt-10 flex max-w-lg flex-col items-center px-6 py-14 text-center">
      <div className="mb-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-red-400">
        <AlertTriangle className="size-5" />
      </div>
      <p className="font-medium text-white">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-zinc-500">{message}</p>
      <div className="mt-5 flex gap-2">
        {onRetry && (
          <button type="button" className="btn-primary" onClick={onRetry}>
            Retry
          </button>
        )}
        <Link href={backHref} className="btn-ghost !px-4 !py-2">
          <ArrowLeft className="size-4" /> {backLabel}
        </Link>
      </div>
    </div>
  );
}

export function WatchButton({ watched, onToggle }: { watched: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={cn(watched ? "btn-ghost !border-violet-500/40 !text-violet-200" : "btn-primary !py-1.5")} onClick={onToggle} aria-pressed={watched}>
      {watched ? "★ Watchlisted" : "☆ Add to Watchlist"}
    </button>
  );
}
