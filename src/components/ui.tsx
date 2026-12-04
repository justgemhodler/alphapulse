"use client";

/* eslint-disable @next/next/no-img-element -- remote token logos come from many CDNs; plain <img> avoids next/image domain config */

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import type { RiskTier } from "@/lib/riskEngine";
import type { CacheStatus } from "@/lib/coingecko";
import { cn } from "@/lib/utils";
import { dexMeta } from "@/lib/brand";

const TIER_STYLES: Record<RiskTier, string> = {
  LOW: "text-emerald-400 bg-emerald-500/10 border-emerald-500/25",
  MODERATE: "text-amber-400 bg-amber-500/10 border-amber-500/25",
  HIGH: "text-red-400 bg-red-500/10 border-red-500/25",
};

export function RiskBadge({ score, tier, showLabel = false, className }: { score: number; tier: RiskTier; showLabel?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums",
        TIER_STYLES[tier],
        className,
      )}
      title={`AlphaPulse Risk Score ${score}/100 — ${tier} RISK`}
    >
      {score}
      {showLabel && <span className="font-sans text-[10px] font-medium tracking-wide">{tier}</span>}
    </span>
  );
}

export function TierLabel({ tier }: { tier: RiskTier }) {
  return (
    <span className={cn("inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold tracking-wide", TIER_STYLES[tier])}>{tier} RISK</span>
  );
}

/** Small round logo with graceful fallback to initials. */
export function RoundLogo({ src, alt, size = 14, className }: { src: string | null | undefined; alt: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-white/10 font-mono font-bold text-zinc-300", className)} style={{ width: size, height: size, fontSize: Math.max(7, size * 0.45) }} aria-hidden>
        {alt.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return <img src={src} alt="" width={size} height={size} loading="lazy" onError={() => setFailed(true)} className={cn("shrink-0 rounded-full object-cover", className)} style={{ width: size, height: size }} />;
}

/** DEX pill with logo (Pump.fun, Raydium, Meteora, Orca…). Pass `dexId` for the logo; `label` is a fallback. */
export function DexBadge({ label, dexId, full = false, logo = true }: { label: string; dexId?: string; full?: boolean; logo?: boolean }) {
  const meta = dexId ? dexMeta(dexId) : null;
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] py-px pr-1.5 text-[10px] font-semibold text-zinc-200", logo && meta ? "pl-0.5" : "pl-1.5")}
      title={meta?.name ?? label}
    >
      {logo && meta && <RoundLogo src={meta.logo} alt={meta.short} size={13} />}
      {meta ? (full ? meta.name : meta.short) : label}
    </span>
  );
}

/** Token avatar with the DEX logo pinned bottom-right (gmgn / axiom style). */
export function TokenDexAvatar({ src, symbol, dexId, size = 34 }: { src: string | null | undefined; symbol: string; dexId: string; size?: number }) {
  const meta = dexMeta(dexId);
  const badge = Math.round(size * 0.44);
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <TokenAvatar src={src} symbol={symbol} size={size} />
      <span className="absolute -bottom-0.5 -right-0.5 rounded-full p-[1.5px]" style={{ background: "#111114", boxShadow: `0 0 0 1px ${meta.color}66` }} title={meta.name}>
        <RoundLogo src={meta.logo} alt={meta.short} size={badge} />
      </span>
    </span>
  );
}

export function TokenAvatar({ src, symbol, size = 28 }: { src: string | null | undefined; symbol: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-violet-500/30 to-purple-500/10 font-mono text-[10px] font-bold text-violet-200"
        style={{ width: size, height: size }}
        aria-hidden
      >
        {symbol.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-full border border-white/10 bg-white/5 object-cover"
      style={{ width: size, height: size }}
    />
  );
}

export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked */
        }
      }}
      className={cn("inline-flex items-center gap-1 rounded-md p-1 text-zinc-500 transition-colors hover:bg-white/5 hover:text-white", className)}
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
    >
      {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
    </button>
  );
}

export function CacheBadge({ status, loading }: { status: CacheStatus | null; loading?: boolean }) {
  if (loading && !status) {
    return <span className="text-xs text-zinc-500">Loading…</span>;
  }
  const map: Record<CacheStatus, { tone: string; label: string; title: string }> = {
    LIVE: { tone: "positive", label: "Live", title: "Live CoinGecko data (30s server cache)" },
    STALE: { tone: "moderate", label: "Cached", title: "CoinGecko rate-limited — showing the last good response" },
    FALLBACK: { tone: "moderate", label: "Snapshot", title: "CoinGecko unavailable — showing a bundled data snapshot" },
  };
  const s = map[status ?? "LIVE"];
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.02] px-2.5 py-1 text-xs text-zinc-400" title={s.title}>
      <span className="pulse-dot" data-tone={s.tone} aria-hidden />
      {s.label}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  icon,
  loading,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  loading?: boolean;
}) {
  return (
    <div className="card card-hover p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <span className="stat-label">{label}</span>
        {icon && <span className="text-zinc-500">{icon}</span>}
      </div>
      {loading ? (
        <div className="mt-3 space-y-2">
          <div className="skeleton h-7 w-28" />
          <div className="skeleton h-4 w-16" />
        </div>
      ) : (
        <>
          <div className="mt-2 font-mono text-xl font-semibold tabular-nums text-white sm:text-2xl">{value}</div>
          {sub && <div className="mt-1 font-mono text-xs tabular-nums">{sub}</div>}
        </>
      )}
    </div>
  );
}

export function SectionHeader({ title, description, right, as: Heading = "h2" }: { title: string; description?: string; right?: ReactNode; as?: "h1" | "h2" }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <Heading className="font-heading text-xl font-medium text-white sm:text-2xl">{title}</Heading>
        {description && <p className="mt-1 text-sm text-zinc-400">{description}</p>}
      </div>
      {right}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-zinc-400">{icon}</div>
      <p className="font-medium text-white">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-zinc-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-7xl px-4 sm:px-6", className)}>{children}</div>;
}

const UTM = "?utm_source=alphapulse&utm_medium=referral";

/**
 * CoinGecko attribution, placed next to the data it covers (per the CoinGecko attribution guide).
 * `onchain` adds the GeckoTerminal credit for DEX pool data.
 */
export function DataAttribution({ onchain = false, className }: { onchain?: boolean; className?: string }) {
  const link = "text-zinc-300 underline-offset-2 hover:text-white hover:underline";
  return (
    <p className={cn("text-[11px] text-zinc-500", className)} data-attribution>
      Data provided by{" "}
      <a href={`https://www.coingecko.com${UTM}`} target="_blank" rel="noreferrer" className={link}>
        CoinGecko
      </a>
      {onchain && (
        <>
          {" "}· On-chain data provided by{" "}
          <a href={`https://www.geckoterminal.com${UTM}`} target="_blank" rel="noreferrer" className={link}>
            GeckoTerminal
          </a>
        </>
      )}
    </p>
  );
}
