"use client";

import { useMemo, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { getPool, getPoolOhlcv, getTokenInfo, peekPool, POOL_PERIOD_KEYS, POOL_PERIODS, type PoolPeriod, type PricePoint } from "@/lib/coingecko";
import { estimatePriceImpact, generateMarketBrief, realizedVolatility, RISK_FACTOR_MAX } from "@/lib/riskEngine";
import { solscanAccountUrl, solscanTokenUrl } from "@/lib/solana";
import { changeColor, cn, formatPct, formatPrice, formatUsdCompact } from "@/lib/utils";
import { useKeyedData } from "@/hooks/useKeyedData";
import { useAiAnalysis } from "@/hooks/useAiAnalysis";
import { AiAnalysisCard } from "../AiAnalysisCard";
import { DexBadge, RiskBadge, TierLabel } from "../ui";
import { useWatchlist } from "../WatchlistProvider";
import {
  AboutText,
  AddressList,
  ChartPanel,
  DetailError,
  DetailGrid,
  DetailHeader,
  DetailSkeleton,
  Panel,
  Pill,
  rangeOf,
  RiskBreakdown,
  SignalList,
  SnapshotStrip,
  StatGrid,
  WatchButton,
} from "./parts";

function seriesSummary(points: PricePoint[] | null) {
  if (!points || points.length < 2) return null;
  const prices = points.map((p) => p.price);
  const first = prices[0];
  const last = prices[prices.length - 1];
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return {
    points: prices.length,
    changePct: ((last - first) / first) * 100,
    rangePct: ((max - min) / last) * 100,
    drawdownFromHighPct: ((last - max) / max) * 100,
    stepVolatilityPct: realizedVolatility(prices),
  };
}

function ageLabel(createdAt: string | null, now: number): string {
  if (!createdAt || !now) return "—";
  const h = (now - Date.parse(createdAt)) / 3_600_000;
  if (!Number.isFinite(h)) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  if (h < 48) return `${Math.round(h)}h`;
  return `${Math.round(h / 24)}d`;
}

export function PoolDetailView({ address }: { address: string }) {
  const { has, toggle } = useWatchlist();
  const [initial] = useState(() => peekPool(address));
  const [now] = useState(() => (typeof window === "undefined" ? 0 : Date.now()));
  const [nonce, setNonce] = useState(0);
  const [period, setPeriod] = useState<PoolPeriod>("24H");

  // Fresh pool data (fetched once per visit; the list handoff renders instantly meanwhile).
  const fresh = useKeyedData(`pool:${address}:${nonce}`, (signal) => getPool(address, signal));
  const pool = fresh.data ?? initial;
  const mint = pool?.baseToken.address ?? null;
  const info = useKeyedData(mint ? `info:${mint}` : null, (signal) => getTokenInfo(mint as string, signal));
  const chart = useKeyedData(`ohlcv:${address}:${period}`, (signal) => getPoolOhlcv(address, period, signal));
  const s24 = useKeyedData(`ohlcv:${address}:24H`, (signal) => getPoolOhlcv(address, "24H", signal));
  const s7d = useKeyedData(`ohlcv:${address}:7D`, (signal) => getPoolOhlcv(address, "7D", signal));

  const brief = useMemo(
    () =>
      pool
        ? generateMarketBrief(
            { symbol: pool.baseToken.symbol, liquidityUsd: pool.liquidityUsd, volume24hUsd: pool.volume24h, change1h: pool.change1h, change24h: pool.change24h, buys24h: pool.buys24h, sells24h: pool.sells24h },
            pool.risk,
          )
        : null,
    [pool],
  );

  // Freeze the AI input once: the fresh fetch (or the handoff if that failed) + price series + token safety.
  const aiPool = fresh.data ?? (fresh.error ? initial : null);
  const aiReady = !!aiPool && !s24.loading && !s7d.loading && !info.loading;
  const aiData = useMemo(() => {
    if (!aiReady || !aiPool) return null;
    const p = aiPool;
    const i = info.data;
    return {
      pair: `${p.baseToken.symbol}/${p.quoteSymbol}`,
      tokenName: p.baseToken.name,
      dex: p.dexLabel,
      priceUsd: p.priceUsd,
      change: { m5: p.change5m, h1: p.change1h, h24: p.change24h },
      liquidityUsd: p.liquidityUsd,
      volume24hUsd: p.volume24h,
      volumeToLiquidity: p.volume24h !== null && p.liquidityUsd ? p.volume24h / p.liquidityUsd : null,
      fdvUsd: p.fdvUsd,
      marketCapUsd: p.marketCapUsd,
      poolCreatedAt: p.createdAt,
      poolAgeHours: p.createdAt && now ? (now - Date.parse(p.createdAt)) / 3_600_000 : null,
      txns24h: { buys: p.buys24h, sells: p.sells24h },
      priceImpactPct: { buy1k: estimatePriceImpact(1_000, p.liquidityUsd), buy10k: estimatePriceImpact(10_000, p.liquidityUsd) },
      priceSeries: { last24h_15m: seriesSummary(s24.data), last7d_1h: seriesSummary(s7d.data) },
      tokenSafety: i
        ? {
            holders: i.holdersCount,
            top10HoldersPct: i.top10HoldersPct,
            mintAuthorityRenounced: i.mintAuthorityRenounced,
            freezeAuthorityRenounced: i.freezeAuthorityRenounced,
            honeypot: i.honeypot,
            geckoTerminalScore: i.gtScore,
            verified: i.gtVerified,
          }
        : null,
      engineRisk: { score: p.risk.score, tier: p.risk.tier, factors: p.risk.factors, factorMax: RISK_FACTOR_MAX },
    };
  }, [aiReady, aiPool, info.data, s24.data, s7d.data, now]);
  const ai = useAiAnalysis("pool", aiPool ? `${aiPool.baseToken.symbol}/${aiPool.quoteSymbol} on ${aiPool.dexLabel}` : "", aiData);

  if (!pool) {
    if (fresh.loading) return <DetailSkeleton />;
    return (
      <DetailError
        title="Couldn't load this pool"
        message={fresh.error ?? "This pool wasn't found on Solana."}
        backHref="/"
        backLabel="Back to Screener"
        onRetry={() => setNonce((n) => n + 1)}
      />
    );
  }

  const volLiq = pool.volume24h !== null && pool.liquidityUsd ? pool.volume24h / pool.liquidityUsd : null;
  const impact1k = estimatePriceImpact(1_000, pool.liquidityUsd);
  const impact10k = estimatePriceImpact(10_000, pool.liquidityUsd);
  const watched = has(pool.baseToken.address);
  const { high, low } = rangeOf(chart.data);
  const totalTx = (pool.buys24h ?? 0) + (pool.sells24h ?? 0);
  const i = info.data;
  const liqHealth = brief?.liquidity.signal === "positive" ? "Healthy" : brief?.liquidity.signal === "negative" ? "Stressed" : "Watch";

  return (
    <div className="space-y-6">
      <DetailHeader
        backHref="/"
        backLabel="Back to Screener"
        imageUrl={pool.baseToken.imageUrl}
        name={`${pool.baseToken.symbol} / ${pool.quoteSymbol}`}
        symbol={pool.baseToken.symbol}
        subtitle={pool.baseToken.name}
        tier={pool.risk.tier}
        pills={
          <>
            <DexBadge label={pool.dexLabel} dexId={pool.dexId} full />
            <Pill tone="zinc">Solana</Pill>
            {pool.sources.includes("trending") && <Pill>Trending</Pill>}
            {pool.sources.includes("new") && <Pill tone="emerald">New listing</Pill>}
            {i?.gtVerified && <Pill tone="emerald">Verified</Pill>}
          </>
        }
        price={pool.priceUsd}
        change24h={pool.change24h}
        links={[
          { label: "GeckoTerminal", href: `https://www.geckoterminal.com/solana/pools/${pool.address}` },
          { label: "Solscan", href: solscanAccountUrl(pool.address) },
          ...(i?.websites[0] ? [{ label: "Website", href: i.websites[0] }] : []),
        ]}
        socials={i?.socials}
        watchButton={
          <WatchButton watched={watched} onToggle={() => toggle({ mint: pool.baseToken.address, symbol: pool.baseToken.symbol, name: pool.baseToken.name, imageUrl: pool.baseToken.imageUrl })} />
        }
      />

      <DetailGrid
        left={
          <>
            <Panel title="Market & On-Chain Stats">
              <StatGrid
                items={[
                  { label: "Pool Liquidity", value: formatUsdCompact(pool.liquidityUsd) },
                  { label: "24h Volume", value: formatUsdCompact(pool.volume24h) },
                  { label: "Vol / Liq", value: volLiq === null ? "—" : `${volLiq.toFixed(2)}×` },
                  { label: "FDV", value: formatUsdCompact(pool.fdvUsd) },
                  { label: "Market Cap", value: formatUsdCompact(pool.marketCapUsd) },
                  { label: "Pool Age", value: ageLabel(pool.createdAt, now) },
                  { label: "1h / 24h", value: <span><span className={changeColor(pool.change1h)}>{formatPct(pool.change1h, 1)}</span> <span className="text-zinc-600">/</span> <span className={changeColor(pool.change24h)}>{formatPct(pool.change24h, 1)}</span></span>, className: "text-xs" },
                  { label: "24h Buys / Sells", value: <span><span className="text-emerald-400">{pool.buys24h?.toLocaleString() ?? "—"}</span> / <span className="text-red-400">{pool.sells24h?.toLocaleString() ?? "—"}</span></span>, className: "text-xs" },
                ]}
              />
            </Panel>
            <RiskBreakdown
              score={pool.risk.score}
              tier={pool.risk.tier}
              factors={[
                { label: "Liquidity depth", points: pool.risk.factors.liquidity, max: RISK_FACTOR_MAX.liquidity },
                { label: "Volatility", points: pool.risk.factors.volatility, max: RISK_FACTOR_MAX.volatility },
                { label: "Volume / liquidity", points: pool.risk.factors.turnover, max: RISK_FACTOR_MAX.turnover },
                { label: "Pool age", points: pool.risk.factors.age, max: RISK_FACTOR_MAX.age },
                { label: "Order flow", points: pool.risk.factors.flow, max: RISK_FACTOR_MAX.flow },
              ]}
              callouts={[
                { label: "$1K impact ≈", value: impact1k === null ? "—" : `${impact1k.toFixed(2)}%` },
                { label: "$10K impact ≈", value: impact10k === null ? "—" : `${impact10k.toFixed(2)}%` },
                ...(totalTx > 0 ? [{ label: "Buy share", value: `${(((pool.buys24h ?? 0) / totalTx) * 100).toFixed(0)}%` }] : []),
              ]}
            />
            <Panel title="Token Safety" icon={<ShieldCheck className="size-4 text-violet-300" />}>
              {info.loading ? (
                <div className="space-y-2">
                  <div className="skeleton h-4 w-full" />
                  <div className="skeleton h-4 w-5/6" />
                  <div className="skeleton h-4 w-4/6" />
                </div>
              ) : i ? (
                <StatGrid
                  items={[
                    { label: "Holders", value: i.holdersCount?.toLocaleString() ?? "—" },
                    { label: "Top-10 Share", value: i.top10HoldersPct === null ? "—" : `${i.top10HoldersPct.toFixed(1)}%`, className: (i.top10HoldersPct ?? 0) > 60 ? "text-amber-400" : undefined },
                    { label: "Mint Authority", value: i.mintAuthorityRenounced === null ? "—" : i.mintAuthorityRenounced ? "Renounced" : "Active", className: i.mintAuthorityRenounced === false ? "text-red-400" : "text-emerald-400" },
                    { label: "Freeze Authority", value: i.freezeAuthorityRenounced === null ? "—" : i.freezeAuthorityRenounced ? "Renounced" : "Active", className: i.freezeAuthorityRenounced === false ? "text-red-400" : "text-emerald-400" },
                    { label: "Honeypot", value: i.honeypot === "unknown" ? "Unknown" : i.honeypot === "yes" ? "Flagged" : "No", className: i.honeypot === "yes" ? "text-red-400" : undefined },
                    { label: "GT Score", value: i.gtScore === null ? "—" : `${i.gtScore.toFixed(0)}/100` },
                  ]}
                />
              ) : (
                <p className="text-sm text-zinc-500">Token safety data unavailable right now.</p>
              )}
            </Panel>
            <Panel title="Contracts">
              <AddressList
                rows={[
                  { label: "Pool address", value: pool.address, href: solscanAccountUrl(pool.address) },
                  { label: "Token mint", value: pool.baseToken.address, href: solscanTokenUrl(pool.baseToken.address) },
                ]}
              />
            </Panel>
            <Panel title={`About ${pool.baseToken.name}`}>
              {info.loading ? <div className="skeleton h-16 w-full" /> : <AboutText text={i?.description ?? ""} fallback={`${pool.baseToken.symbol} trades against ${pool.quoteSymbol} on ${pool.dexLabel}, Solana.`} />}
            </Panel>
          </>
        }
        center={
          <ChartPanel
            periods={POOL_PERIOD_KEYS}
            period={period}
            onPeriod={setPeriod}
            periodLabel={POOL_PERIODS[period].label}
            points={chart.data}
            loading={chart.loading}
            error={chart.error}
            footer={
              <SnapshotStrip
                items={[
                  { label: "Period high", value: formatPrice(high) },
                  { label: "Period low", value: formatPrice(low) },
                  { label: "Liquidity", value: liqHealth, className: liqHealth === "Healthy" ? "text-emerald-400" : liqHealth === "Stressed" ? "text-red-400" : "text-amber-400" },
                  { label: "$10K slippage", value: impact10k === null ? "—" : `${impact10k.toFixed(2)}%`, className: cn((impact10k ?? 0) > 5 ? "text-red-400" : (impact10k ?? 0) > 1 ? "text-amber-400" : "text-emerald-400") },
                ]}
              />
            }
          />
        }
        right={
          <AiAnalysisCard
            result={ai.result}
            loading={!aiReady || ai.loading}
            error={ai.error}
            onRetry={ai.retry}
            badge={
              <>
                <TierLabel tier={pool.risk.tier} />
                <RiskBadge score={pool.risk.score} tier={pool.risk.tier} />
              </>
            }
            fallback={
              brief ? (
                <SignalList
                  headline={brief.headline}
                  rows={[
                    { title: "Slippage risk", ...brief.slippage },
                    { title: "Liquidity health", ...brief.liquidity },
                    { title: `Momentum · ${brief.momentum.label}`, ...brief.momentum },
                    { title: "Verdict", ...brief.verdict },
                  ]}
                />
              ) : null
            }
          />
        }
      />
    </div>
  );
}
