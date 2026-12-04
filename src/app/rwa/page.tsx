"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, Info, Landmark, RefreshCw, Search, X } from "lucide-react";
import { getRwaMarkets, getSimplePrices, type CacheStatus, type MarketCoin } from "@/lib/coingecko";
import { usePolling } from "@/hooks/usePolling";
import { changeColor, cn, formatPct, formatPrice, formatUsdCompact } from "@/lib/utils";
import { CacheBadge, DataAttribution, EmptyState, KpiCard, PageContainer, SectionHeader, TokenAvatar } from "@/components/ui";
import { Pagination, usePagination } from "@/components/Pagination";
import { Sparkline } from "@/components/Sparkline";

type VolatilityTier = "Stable" | "Moderate" | "High";

/** Intraday range as % of price, falling back to |24h change|. */
function volatilityTier(coin: MarketCoin): { tier: VolatilityTier; rangePct: number | null } {
  const { high_24h: hi, low_24h: lo, current_price: px, price_change_percentage_24h: ch } = coin;
  const rangePct = hi !== null && lo !== null && px ? ((hi - lo) / px) * 100 : ch !== null ? Math.abs(ch) : null;
  if (rangePct === null) return { tier: "Moderate", rangePct };
  if (rangePct < 2) return { tier: "Stable", rangePct };
  if (rangePct < 6) return { tier: "Moderate", rangePct };
  return { tier: "High", rangePct };
}

const VOL_STYLES: Record<VolatilityTier, string> = {
  Stable: "text-emerald-400 bg-emerald-500/10 border-emerald-500/25",
  Moderate: "text-amber-400 bg-amber-500/10 border-amber-500/25",
  High: "text-red-400 bg-red-500/10 border-red-500/25",
};

export default function RwaPage() {
  const markets = usePolling((signal) => getRwaMarkets(signal), 90_000);
  const prices = usePolling(async (signal) => (await getSimplePrices(signal)).data, 60_000);

  const coins = useMemo(() => markets.data?.coins ?? [], [markets.data]);
  const [query, setQuery] = useState("");
  const router = useRouter();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return coins;
    return coins.filter((c) => c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q) || c.id.includes(q));
  }, [coins, query]);
  const pager = usePagination(filtered, 25);

  /** Market-cap-weighted 24h performance of the RWA basket. */
  const sector = useMemo(() => {
    let weighted = 0;
    let totalCap = 0;
    let totalVolume = 0;
    for (const c of coins) {
      totalVolume += c.total_volume ?? 0;
      if (c.market_cap && c.price_change_percentage_24h !== null) {
        weighted += c.market_cap * c.price_change_percentage_24h;
        totalCap += c.market_cap;
      }
    }
    return { change: totalCap > 0 ? weighted / totalCap : null, totalCap, totalVolume };
  }, [coins]);

  const btcChange = prices.data?.bitcoin?.usd_24h_change ?? null;
  const solChange = prices.data?.solana?.usd_24h_change ?? null;
  const spreadVsBtc = sector.change !== null && btcChange !== null ? sector.change - btcChange : null;
  const usedFallback = markets.data?.usedFallback ?? false;
  const cache: CacheStatus | null = markets.data?.cache ?? null;

  return (
    <PageContainer className="space-y-8 pt-10 sm:pt-14">
      <div className="space-y-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-zinc-300">
          <Landmark className="size-3.5 text-violet-300" /> Real-World Assets
        </span>
        <h1 className="font-heading text-3xl font-medium tracking-tight text-white sm:text-4xl">
          Tokenized Stocks &amp; <span className="gradient-text">RWA Monitor</span>
        </h1>
        <p className="max-w-2xl text-zinc-400">
          Track tokenized treasuries, credit, commodities and equities on-chain, benchmarked against BTC and SOL in real time.
        </p>
      </div>

      {/* Benchmarks */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Sector benchmarks">
        <KpiCard
          label={usedFallback ? "Top-100 Basket 24h" : "RWA Sector 24h"}
          loading={markets.loading && !markets.data}
          value={<span className={changeColor(sector.change)}>{formatPct(sector.change)}</span>}
          sub={<span className="text-zinc-500">Mcap-weighted · {formatUsdCompact(sector.totalCap)}</span>}
        />
        <KpiCard
          label="Bitcoin 24h"
          loading={prices.loading && !prices.data}
          value={<span className={changeColor(btcChange)}>{formatPct(btcChange)}</span>}
          sub={<span className="text-zinc-500">{formatPrice(prices.data?.bitcoin?.usd ?? null)}</span>}
        />
        <KpiCard
          label="Solana 24h"
          loading={prices.loading && !prices.data}
          value={<span className={changeColor(solChange)}>{formatPct(solChange)}</span>}
          sub={<span className="text-zinc-500">{formatPrice(prices.data?.solana?.usd ?? null)}</span>}
        />
        <KpiCard
          label="RWA vs BTC Spread"
          loading={(markets.loading && !markets.data) || (prices.loading && !prices.data)}
          value={<span className={changeColor(spreadVsBtc)}>{spreadVsBtc === null ? "—" : `${spreadVsBtc > 0 ? "+" : ""}${spreadVsBtc.toFixed(2)} pp`}</span>}
          sub={
            <span className="text-zinc-500">
              {spreadVsBtc === null ? "Awaiting data" : spreadVsBtc >= 0 ? "RWA outperforming BTC" : "RWA lagging BTC"}
            </span>
          }
        />
      </section>

      {usedFallback && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4 text-sm text-amber-200">
          <Info className="mt-0.5 size-4 shrink-0" />
          The RWA category endpoint is rate-limited right now, so this view shows the top-100 assets by market cap. It will switch back automatically.
        </div>
      )}

      <section className="space-y-4">
        <SectionHeader
          title={usedFallback ? "Top Market Assets" : "RWA & Tokenized Asset Leaderboard"}
          description="Ranked by market cap. Volatility tier uses the 24h high–low range relative to price."
          right={
            <div className="flex items-center gap-2">
              <CacheBadge status={cache} loading={markets.loading} />
              <button type="button" className="btn-ghost !p-2" onClick={markets.refresh} aria-label="Refresh markets">
                <RefreshCw className={cn("size-4", markets.loading && "animate-spin")} />
              </button>
            </div>
          }
        />

        <div className="card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-white/[0.08] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  pager.setPage(1);
                }}
                placeholder="Search asset name or symbol…"
                className="input pl-9 pr-8"
                aria-label="Search RWA and tokenized stocks"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    pager.setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:text-white"
                  aria-label="Clear search"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <p className="text-xs text-zinc-500">
              {query ? (
                <>
                  <span className="font-mono text-zinc-300">{filtered.length}</span> of {coins.length} assets match
                </>
              ) : (
                "Click any asset for details & AI analysis"
              )}
            </p>
          </div>

          {markets.error && coins.length === 0 ? (
            <EmptyState
              icon={<AlertTriangle className="size-5" />}
              title="Couldn't load RWA markets"
              description={markets.error}
              action={<button type="button" className="btn-primary" onClick={markets.refresh}>Retry</button>}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table w-full min-w-[980px] text-sm">
                <thead>
                  <tr className="text-left">
                    <th className="px-4 py-3">Rank</th>
                    <th className="px-3 py-3">Asset</th>
                    <th className="px-3 py-3 text-right">Price (USD)</th>
                    <th className="px-3 py-3 text-right">24h Change</th>
                    <th className="px-3 py-3 text-right">24h Volume</th>
                    <th className="px-3 py-3 text-right">Market Cap</th>
                    <th className="px-3 py-3 text-center">Last 7 Days</th>
                    <th className="px-4 py-3 text-right">Volatility</th>
                  </tr>
                </thead>
                <tbody>
                  {markets.loading && coins.length === 0
                    ? Array.from({ length: 10 }).map((_, i) => (
                        <tr key={i}>
                          <td className="px-4 py-3.5"><div className="skeleton h-3.5 w-6" /></td>
                          <td className="px-3 py-3.5"><div className="flex items-center gap-3"><div className="skeleton size-7 rounded-full" /><div className="skeleton h-3.5 w-28" /></div></td>
                          {Array.from({ length: 6 }).map((__, j) => (
                            <td key={j} className="px-3 py-3.5"><div className="skeleton ml-auto h-3.5 w-16" /></td>
                          ))}
                        </tr>
                      ))
                    : pager.pageItems.map((coin, i) => {
                        const vol = volatilityTier(coin);
                        return (
                          <tr
                            key={coin.id}
                            className="group cursor-pointer"
                            onClick={() => router.push(`/asset/${coin.id}`)}
                          >
                            <td className="px-4 py-3 font-mono text-zinc-500">{coin.market_cap_rank ?? pager.start + i + 1}</td>
                            <td className="px-3 py-3">
                              <Link
                                href={`/asset/${coin.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-3 text-left"
                                aria-label={`View ${coin.name} details and AI analysis`}
                              >
                                <TokenAvatar src={coin.image} symbol={coin.symbol} />
                                <span className="min-w-0">
                                  <span className="block max-w-[220px] truncate font-medium text-white group-hover:text-violet-200">{coin.name}</span>
                                  <span className="block font-mono text-xs uppercase text-zinc-500">{coin.symbol}</span>
                                </span>
                              </Link>
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-white">{formatPrice(coin.current_price)}</td>
                            <td className={cn("px-3 py-3 text-right font-mono tabular-nums", changeColor(coin.price_change_percentage_24h))}>
                              {formatPct(coin.price_change_percentage_24h)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-200">{formatUsdCompact(coin.total_volume)}</td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-200">{formatUsdCompact(coin.market_cap)}</td>
                            <td className="px-3 py-2">
                              <div className="flex items-center justify-center gap-2">
                                <Sparkline prices={coin.sparkline_in_7d?.price ?? []} change={coin.price_change_percentage_7d_in_currency} />
                                <span className={cn("w-14 text-right font-mono text-[11px] tabular-nums", changeColor(coin.price_change_percentage_7d_in_currency ?? null))}>
                                  {formatPct(coin.price_change_percentage_7d_in_currency ?? null, 1)}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <span
                                className={cn("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold", VOL_STYLES[vol.tier])}
                                title={vol.rangePct !== null ? `24h range ${vol.rangePct.toFixed(2)}% of price` : undefined}
                              >
                                {vol.tier}
                                {vol.rangePct !== null && <span className="font-mono font-normal opacity-80">{vol.rangePct.toFixed(1)}%</span>}
                              </span>
                              <ChevronRight className="ml-2 inline size-4 text-zinc-600 transition-colors group-hover:text-zinc-300" aria-hidden />
                            </td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
              {!markets.loading && coins.length > 0 && filtered.length === 0 && (
                <EmptyState icon={<Search className="size-5" />} title="No assets match" description={`Nothing matches “${query}”. Try a name like “Ondo” or a symbol like “XAUT”.`} />
              )}
              <Pagination
                page={pager.page}
                pageCount={pager.pageCount}
                pageSize={pager.pageSize}
                total={pager.total}
                start={pager.start}
                onPageChange={pager.setPage}
                onPageSizeChange={pager.setPageSize}
                itemLabel="assets"
              />
            </div>
          )}
        </div>
        <DataAttribution className="mt-3" />
      </section>

    </PageContainer>
  );
}
