"use client";

import { ShieldAlert, Waves } from "lucide-react";
import { getSimplePrices, getSolanaPools } from "@/lib/coingecko";
import { usePolling } from "@/hooks/usePolling";
import { changeColor, formatPct, formatPrice } from "@/lib/utils";
import { KpiCard, PageContainer, RoundLogo, SectionHeader } from "@/components/ui";
import { COIN_LOGOS } from "@/lib/brand";
import { PoolScreener } from "@/components/PoolScreener";

function CoinIcon({ symbol }: { symbol: "BTC" | "SOL" }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-zinc-300">
      <RoundLogo src={symbol === "BTC" ? COIN_LOGOS.bitcoin : COIN_LOGOS.solana} alt={symbol} size={22} className="ring-1 ring-white/10" />
      {symbol}
    </span>
  );
}

export default function ScreenerPage() {
const prices = usePolling(async (signal) => (await getSimplePrices(signal)).data, 60_000);
const pools = usePolling((signal) => getSolanaPools(signal), 60_000);

const poolList = pools.data?.pools ?? [];
const highRisk = poolList.filter((p) => p.risk.tier === "HIGH").length;
const btc = prices.data?.bitcoin;
const sol = prices.data?.solana;

return (
    <PageContainer className="space-y-10 pt-8 sm:pt-10">
      {/* KPI row */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Live market KPIs">
        <KpiCard
          label="Bitcoin (USD)"
          icon={<CoinIcon symbol="BTC" />}
          loading={prices.loading && !prices.data}
          value={formatPrice(btc?.usd ?? null)}
          sub={<span className={changeColor(btc?.usd_24h_change)}>{formatPct(btc?.usd_24h_change)} 24h</span>}
        />
        <KpiCard
          label="Solana (USD)"
          icon={<CoinIcon symbol="SOL" />}
          loading={prices.loading && !prices.data}
          value={formatPrice(sol?.usd ?? null)}
          sub={<span className={changeColor(sol?.usd_24h_change)}>{formatPct(sol?.usd_24h_change)} 24h</span>}
        />
        <KpiCard
          label="Tracked Solana Pools"
          icon={<Waves className="size-4" />}
          loading={pools.loading && !pools.data}
          value={poolList.length}
          sub={<span className="text-zinc-500">Trending + new listings</span>}
        />
        <KpiCard
          label="High-Risk Alerts"
          icon={<ShieldAlert className="size-4" />}
          loading={pools.loading && !pools.data}
          value={<span className={highRisk > 0 ? "text-red-400" : "text-white"}>{highRisk}</span>}
          sub={<span className="text-zinc-500">Risk score ≥ 65</span>}
        />
      </section>

      {/* Screener */}
      <section className="space-y-4">
        <SectionHeader
          title="Solana Long-Tail Pool Screener"
          description="Trending and newly created Solana DEX pools, scored 0–100 for liquidity and volatility risk. Refreshes every 60s."
        />
        <PoolScreener
          pools={poolList}
          loading={pools.loading}
          error={pools.error}
          cache={pools.data?.cache ?? null}
          onRefresh={pools.refresh}
        />
      </section>
    </PageContainer>
  );
}
