"use client";

import { useMemo, useState } from "react";
import {
  ASSET_PERIOD_KEYS,
  ASSET_PERIODS,
  getCoinDetail,
  getMarketChart,
  getSimplePrices,
  getTokensMulti,
  peekMarketCoin,
  type AssetPeriod,
} from "@/lib/coingecko";
import { ASSET_FACTOR_MAX, estimatePriceImpact, generateAssetAnalysis } from "@/lib/riskEngine";
import { solscanTokenUrl } from "@/lib/solana";
import { changeColor, formatAmount, formatPct, formatPrice, formatUsdCompact } from "@/lib/utils";
import { useKeyedData } from "@/hooks/useKeyedData";
import { useAiAnalysis } from "@/hooks/useAiAnalysis";
import { AiAnalysisCard } from "../AiAnalysisCard";
import { DataAttribution, RiskBadge } from "../ui";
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

export function AssetDetailView({ id }: { id: string }) {
  const { has, toggle } = useWatchlist();
  const [coin] = useState(() => peekMarketCoin(id));
  const [nonce, setNonce] = useState(0);
  const [period, setPeriod] = useState<AssetPeriod>("7D");

  const detailQ = useKeyedData(`detail:${id}:${nonce}`, (signal) => getCoinDetail(id, signal));
  const chart7d = useKeyedData(`chart:${id}:7D`, (signal) => getMarketChart(id, 7, signal));
  const periodChart = useKeyedData(period !== "7D" ? `chart:${id}:${period}` : null, (signal) => getMarketChart(id, ASSET_PERIODS[period].days, signal));
  const prices = useKeyedData("simple-prices", async (signal) => (await getSimplePrices(signal)).data);
  const detail = detailQ.data?.detail ?? null;
  const mint = detail?.solanaMint ?? null;
  const solLiq = useKeyedData(mint ? `sol:${mint}` : null, async (signal) => (await getTokensMulti([mint as string], signal)).tokens[0]?.liquidityUsd ?? null);

  const btcChange = prices.data?.bitcoin?.usd_24h_change ?? null;
  const solChange = prices.data?.solana?.usd_24h_change ?? null;
  const settled = !detailQ.loading && !chart7d.loading && !prices.loading && (!mint || !solLiq.loading);

  const symbol = (detail?.symbol ?? coin?.symbol ?? id).toUpperCase();
  const name = detail?.name ?? coin?.name ?? id;
  const priceUsd = detail?.priceUsd ?? coin?.current_price ?? null;
  const change24h = detail?.change24h ?? coin?.price_change_percentage_24h ?? null;
  const marketCap = detail?.marketCapUsd ?? coin?.market_cap ?? null;
  const volume = detail?.volume24hUsd ?? coin?.total_volume ?? null;
  const low24 = detail?.low24h ?? coin?.low_24h ?? null;
  const high24 = detail?.high24h ?? coin?.high_24h ?? null;

  const analysis = useMemo(() => {
    if (!settled || (!detail && !coin)) return null;
    return generateAssetAnalysis({
      symbol,
      priceUsd,
      categories: detail?.categories ?? [],
      marketCapUsd: marketCap,
      volume24hUsd: volume,
      change24h,
      change7d: detail?.change7d ?? null,
      change30d: detail?.change30d ?? null,
      athChangePct: detail?.athChangePct ?? null,
      prices: (chart7d.data ?? []).map((p) => p.price),
      btcChange24h: btcChange,
      solanaMint: mint,
      solanaLiquidityUsd: solLiq.data ?? null,
    });
  }, [settled, detail, coin, symbol, priceUsd, marketCap, volume, change24h, chart7d.data, btcChange, mint, solLiq.data]);

  const aiData = useMemo(() => {
    if (!analysis) return null;
    const ps = (chart7d.data ?? []).map((p) => p.price);
    return {
      name,
      symbol,
      categories: (detail?.categories ?? []).slice(0, 8),
      priceUsd,
      change: { h24: change24h, d7: detail?.change7d, d30: detail?.change30d, y1: detail?.change1y },
      range24h: { low: low24, high: high24 },
      marketCapUsd: marketCap,
      fdvUsd: detail?.fdvUsd,
      volume24hUsd: volume,
      athUsd: detail?.athUsd,
      athChangePct: detail?.athChangePct,
      athDate: detail?.athDate,
      circulatingSupply: detail?.circulatingSupply,
      totalSupply: detail?.totalSupply,
      rank: detail?.rank ?? coin?.market_cap_rank,
      chainCount: detail?.chainCount,
      price7d: ps.length ? { start: ps[0], end: ps[ps.length - 1], min: Math.min(...ps), max: Math.max(...ps), points: ps.length } : null,
      benchmarks24h: { btc: btcChange, sol: solChange },
      solana: { mint, dexLiquidityUsd: solLiq.data ?? null },
      engineRisk: {
        score: analysis.risk.score,
        tier: analysis.risk.tier,
        assetClass: analysis.assetClass,
        factors: analysis.risk.factors,
        dailyVolatilityPct: analysis.risk.volatilityPct,
        range7dPct: analysis.risk.rangePct,
        volumeToMcapPct: analysis.risk.turnoverPct,
      },
      descriptionExcerpt: (detail?.description ?? "").slice(0, 500),
    };
  }, [analysis, chart7d.data, name, symbol, detail, priceUsd, change24h, low24, high24, marketCap, volume, coin, btcChange, solChange, mint, solLiq.data]);
  const ai = useAiAnalysis("asset", `${name} (${symbol})`, aiData);

  if (!detail && !coin) {
    if (detailQ.loading) return <DetailSkeleton />;
    return (
      <DetailError
        title="Couldn't load this asset"
        message={detailQ.error ?? "Asset not found."}
        backHref="/rwa"
        backLabel="Back to RWA Monitor"
        onRetry={() => setNonce((n) => n + 1)}
      />
    );
  }

  const chartPoints = period === "7D" ? chart7d.data : periodChart.data;
  const chartLoading = period === "7D" ? chart7d.loading : periodChart.loading;
  const chartError = period === "7D" ? chart7d.error : periodChart.error;
  const { high, low } = rangeOf(chartPoints);
  const turnover = analysis?.risk.turnoverPct ?? null;
  const spread = change24h !== null && btcChange !== null ? change24h - btcChange : null;
  const liqLabel = turnover === null ? "—" : turnover >= 3 ? "Active" : turnover >= 0.2 ? "Moderate" : "Mint/redeem";
  const impact1k = estimatePriceImpact(1_000, solLiq.data ?? null);
  const impact10k = estimatePriceImpact(10_000, solLiq.data ?? null);
  const watched = mint ? has(mint) : false;

  return (
    <div className="space-y-6">
      <DetailHeader
        backHref="/rwa"
        backLabel="Back to RWA Monitor"
        imageUrl={detail?.imageUrl ?? coin?.image}
        name={name}
        symbol={symbol}
        subtitle={detail?.rank ?? coin?.market_cap_rank ? `Market cap rank #${detail?.rank ?? coin?.market_cap_rank}` : undefined}
        tier={analysis?.risk.tier ?? null}
        loading={detailQ.loading}
        pills={
          <>
            {analysis && <Pill>{analysis.assetClass}</Pill>}
            {(detail?.categories ?? []).slice(0, 3).map((c) => (
              <Pill key={c} tone="zinc">
                {c}
              </Pill>
            ))}
            {mint && <Pill tone="emerald">On Solana</Pill>}
          </>
        }
        price={priceUsd}
        change24h={change24h}
        links={[
          { label: "CoinGecko", href: `https://www.coingecko.com/en/coins/${id}` },
          ...(detail?.homepage ? [{ label: "Website", href: detail.homepage }] : []),
          ...(detail?.whitepaper ? [{ label: "Docs", href: detail.whitepaper }] : []),
          ...(mint ? [{ label: "Solscan", href: solscanTokenUrl(mint) }] : []),
        ]}
        socials={detail?.socials}
        watchButton={
          mint ? (
            <WatchButton watched={watched} onToggle={() => toggle({ mint, symbol, name, imageUrl: detail?.imageUrl ?? coin?.image ?? null })} />
          ) : (
            <button type="button" className="btn-ghost" disabled title="The on-chain watchlist tracks Solana SPL mints — this asset has no Solana mint.">
              ☆ Not on Solana
            </button>
          )
        }
      />

      <DetailGrid
        left={
          <>
            <Panel title="Market Stats">
              <StatGrid
                loading={detailQ.loading && !coin}
                items={[
                  { label: "Market Cap", value: formatUsdCompact(marketCap) },
                  { label: "24h Volume", value: formatUsdCompact(volume) },
                  { label: "FDV", value: formatUsdCompact(detail?.fdvUsd ?? null) },
                  { label: "24h Range", value: `${formatPrice(low24)} – ${formatPrice(high24)}`, className: "text-[11px]" },
                  { label: "7D", value: formatPct(detail?.change7d ?? null), className: changeColor(detail?.change7d) },
                  { label: "30D", value: formatPct(detail?.change30d ?? null), className: changeColor(detail?.change30d) },
                  { label: "1Y", value: formatPct(detail?.change1y ?? null), className: changeColor(detail?.change1y) },
                  { label: "All-Time High", value: <span>{formatPrice(detail?.athUsd ?? null)} <span className={changeColor(detail?.athChangePct)}>({formatPct(detail?.athChangePct ?? null, 0)})</span></span>, className: "text-[11px]" },
                  { label: "Circulating", value: detail?.circulatingSupply ? formatAmount(detail.circulatingSupply) : "—" },
                  { label: "Chains", value: detail?.chainCount ? String(detail.chainCount) : "—" },
                ]}
              />
            </Panel>
            {analysis ? (
              <RiskBreakdown
                score={analysis.risk.score}
                tier={analysis.risk.tier}
                factors={[
                  { label: "Volatility", points: analysis.risk.factors.volatility, max: ASSET_FACTOR_MAX.volatility },
                  { label: "Liquidity / turnover", points: analysis.risk.factors.liquidity, max: ASSET_FACTOR_MAX.liquidity },
                  { label: "Drawdown from ATH", points: analysis.risk.factors.drawdown, max: ASSET_FACTOR_MAX.drawdown },
                ]}
                callouts={[
                  ...(analysis.risk.volatilityPct !== null ? [{ label: "σ daily ≈", value: `${analysis.risk.volatilityPct.toFixed(2)}%` }] : []),
                  ...(analysis.risk.rangePct !== null ? [{ label: "7d range", value: `${analysis.risk.rangePct.toFixed(2)}%` }] : []),
                  ...(turnover !== null ? [{ label: "Vol/Mcap", value: `${turnover.toFixed(2)}%` }] : []),
                  ...(impact1k !== null ? [{ label: "SOL $1K impact ≈", value: `${impact1k.toFixed(2)}%` }] : []),
                  ...(impact10k !== null ? [{ label: "SOL $10K impact ≈", value: `${impact10k.toFixed(2)}%` }] : []),
                ]}
              />
            ) : (
              <div className="skeleton h-56 w-full rounded-2xl" />
            )}
            <Panel title="Identifiers">
              <AddressList
                rows={[
                  { label: "CoinGecko ID", value: id, href: `https://www.coingecko.com/en/coins/${id}` },
                  ...(mint ? [{ label: "Solana SPL mint", value: mint, href: solscanTokenUrl(mint) }] : []),
                ]}
              />
              {mint && (
                <div className="mt-3 flex items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-xs">
                  <span className="stat-label">Solana DEX liquidity</span>
                  <span className="font-mono text-white">{solLiq.loading ? "…" : formatUsdCompact(solLiq.data ?? null)}</span>
                </div>
              )}
            </Panel>
            <Panel title={`About ${name}`}>{detailQ.loading ? <div className="skeleton h-20 w-full" /> : <AboutText text={detail?.description ?? ""} />}</Panel>
          </>
        }
        center={
          <ChartPanel
            periods={ASSET_PERIOD_KEYS}
            period={period}
            onPeriod={setPeriod}
            periodLabel={ASSET_PERIODS[period].label}
            points={chartPoints}
            loading={chartLoading}
            error={chartError}
            footer={
              <SnapshotStrip
                items={[
                  { label: "Period high", value: formatPrice(high) },
                  { label: "Period low", value: formatPrice(low) },
                  { label: "Liquidity", value: liqLabel, className: liqLabel === "Active" ? "text-emerald-400" : liqLabel === "Moderate" ? "text-amber-400" : "text-zinc-300" },
                  { label: "vs BTC 24h", value: spread === null ? "—" : `${spread > 0 ? "+" : ""}${spread.toFixed(2)} pp`, className: changeColor(spread) },
                ]}
              />
            }
          />
        }
        right={
          <AiAnalysisCard
            result={ai.result}
            loading={!analysis || ai.loading}
            error={ai.error}
            onRetry={ai.retry}
            badge={
              analysis ? (
                <>
                  <span className="rounded border border-white/10 px-1.5 py-px text-[10px] uppercase tracking-wide text-zinc-400">{analysis.assetClass}</span>
                  <RiskBadge score={analysis.risk.score} tier={analysis.risk.tier} />
                </>
              ) : null
            }
            fallback={analysis ? <SignalList headline={analysis.headline} rows={[...analysis.points, analysis.verdict]} /> : null}
          />
        }
      />
      <DataAttribution onchain />
    </div>
  );
}
