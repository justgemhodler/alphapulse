"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Bookmark, BookmarkCheck, Flame, RefreshCw, Search, Sparkle, Sparkles } from "lucide-react";
import type { CacheStatus, SolanaPool } from "@/lib/coingecko";
import { changeColor, cn, formatPct, formatPrice, formatUsdCompact } from "@/lib/utils";
import { CacheBadge, DataAttribution, DexBadge, EmptyState, RiskBadge, RoundLogo, TokenAvatar } from "./ui";
import { compactAge, dexMeta } from "@/lib/brand";
import { useWatchlist } from "./WatchlistProvider";
import { Pagination, usePagination } from "./Pagination";

type Filter = "all" | "trending" | "new" | "high-risk";
type SortKey = "price" | "change1h" | "change24h" | "volume" | "liquidity" | "risk";

const FILTERS: Array<{ id: Filter; label: string; icon: typeof Flame }> = [
  { id: "all", label: "All Pools", icon: Sparkles },
  { id: "trending", label: "Trending", icon: Flame },
  { id: "new", label: "New Listings", icon: Sparkle },
  { id: "high-risk", label: "High Risk Alerts", icon: AlertTriangle },
];

const SORT_VALUE: Record<SortKey, (p: SolanaPool) => number | null> = {
  price: (p) => p.priceUsd,
  change1h: (p) => p.change1h,
  change24h: (p) => p.change24h,
  volume: (p) => p.volume24h,
  liquidity: (p) => p.liquidityUsd,
  risk: (p) => p.risk.score,
};

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; dir: "asc" | "desc" } | null;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort?.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.dir === "desc" ? ArrowDown : ArrowUp;
  return (
    <th className={cn("px-3 py-3 font-medium", className)} aria-sort={active ? (sort.dir === "desc" ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={() => onSort(sortKey)} className={cn("inline-flex items-center gap-1 hover:text-white", active && "text-white")}>
        {label}
        <Icon className="size-3" />
      </button>
    </th>
  );
}

export function PoolScreener({
  pools,
  loading,
  error,
  cache,
  onRefresh,
}: {
  pools: SolanaPool[];
  loading: boolean;
  error: string | null;
  cache: CacheStatus | null;
  onRefresh: () => void;
}) {
  const { has, toggle } = useWatchlist();
  // Wall-clock for pool ages; rows only render client-side after data loads.
  const [now] = useState(() => (typeof window === "undefined" ? 0 : Date.now()));
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  /** Provider filter, keyed by the DEX family short name ("Pump.fun", "Raydium"…); null = all. */
  const [provider, setProvider] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" } | null>({ key: "volume", dir: "desc" });

  const counts = useMemo(
    () => ({
      all: pools.length,
      trending: pools.filter((p) => p.sources.includes("trending")).length,
      new: pools.filter((p) => p.sources.includes("new")).length,
      "high-risk": pools.filter((p) => p.risk.tier === "HIGH").length,
    }),
    [pools],
  );

  // Providers present in the current tab, with counts (most pools first).
  const providers = useMemo(() => {
    const inTab = pools.filter((p) => filter === "all" || (filter === "trending" ? p.sources.includes("trending") : filter === "new" ? p.sources.includes("new") : p.risk.tier === "HIGH"));
    const map = new Map<string, { short: string; logo: string | null; count: number }>();
    for (const p of inTab) {
      const m = dexMeta(p.dexId);
      const cur = map.get(m.short);
      if (cur) cur.count += 1;
      else map.set(m.short, { short: m.short, logo: m.logo, count: 1 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [pools, filter]);

  const rows = useMemo(() => {
    const norm = (v: string) => v.toLowerCase().replace(/[\s._-]+/g, "");
    const q = query.trim().toLowerCase();
    const nq = norm(q);
    let list = pools.filter((p) => {
      if (filter === "trending" && !p.sources.includes("trending")) return false;
      if (filter === "new" && !p.sources.includes("new")) return false;
      if (filter === "high-risk" && p.risk.tier !== "HIGH") return false;
      const meta = dexMeta(p.dexId);
      if (provider && meta.short !== provider) return false;
      if (!q) return true;
      return (
        p.baseToken.symbol.toLowerCase().includes(q) ||
        p.baseToken.name.toLowerCase().includes(q) ||
        p.quoteSymbol.toLowerCase().includes(q) ||
        p.baseToken.address.toLowerCase() === q ||
        // provider search: "pump.fun", "pumpfun", "raydium clmm", "meteora", "orca"…
        norm(p.dexId).includes(nq) ||
        norm(meta.name).includes(nq) ||
        norm(meta.short).includes(nq)
      );
    });
    if (sort) {
      const get = SORT_VALUE[sort.key];
      list = [...list].sort((a, b) => {
        const av = get(a);
        const bv = get(b);
        if (av === null && bv === null) return 0;
        if (av === null) return 1;
        if (bv === null) return -1;
        return sort.dir === "desc" ? bv - av : av - bv;
      });
    }
    return list;
  }, [pools, filter, query, sort, provider]);

  const pager = usePagination(rows, 25);

  const onSort = (key: SortKey) => {
    pager.setPage(1);
    setSort((prev) => (prev?.key === key ? (prev.dir === "desc" ? { key, dir: "asc" } : null) : { key, dir: "desc" }));
  };


  return (
    <section id="screener" className="card overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-white/[0.08] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 overflow-x-auto px-1 pb-1 lg:pb-0">
          <div className="tab-group" role="tablist" aria-label="Pool filters">
            {FILTERS.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" role="tab" aria-selected={filter === id} data-active={filter === id} className="tab" onClick={() => {
                  setFilter(id);
                  pager.setPage(1);
                }}>
                <Icon className="size-3.5" />
                {label}
                <span className={cn("font-mono text-[11px]", filter === id ? "text-zinc-500" : "text-zinc-600")}>{counts[id]}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                pager.setPage(1);
              }}
              placeholder="Search token, symbol or provider (pump.fun, Raydium…)"
              className="input pl-9"
              aria-label="Search pools"
            />
          </div>
          <CacheBadge status={cache} loading={loading} />
          <button type="button" className="btn-ghost !p-2" onClick={onRefresh} aria-label="Refresh pools" title="Refresh">
            <RefreshCw className={cn("size-4", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      {/* Provider filter (DEX / launchpad) */}
      {providers.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-white/[0.08] px-4 py-2.5" role="group" aria-label="Filter by provider">
          <span className="stat-label shrink-0 pr-1">Provider</span>
          <button
            type="button"
            aria-pressed={provider === null}
            onClick={() => {
              setProvider(null);
              pager.setPage(1);
            }}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              provider === null ? "border-white bg-white text-black" : "border-white/[0.08] bg-white/[0.02] text-zinc-300 hover:border-white/20 hover:text-white",
            )}
          >
            All
          </button>
          {providers.map((p) => {
            const active = provider === p.short;
            return (
              <button
                key={p.short}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setProvider(active ? null : p.short);
                  pager.setPage(1);
                }}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-xs font-medium transition-colors",
                  active ? "border-violet-500/50 bg-violet-500/15 text-white" : "border-white/[0.08] bg-white/[0.02] text-zinc-300 hover:border-white/20 hover:text-white",
                )}
              >
                <RoundLogo src={p.logo} alt={p.short} size={18} />
                {p.short}
                <span className={cn("font-mono text-[10px]", active ? "text-violet-200" : "text-zinc-500")}>{p.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {error && pools.length === 0 ? (
        <EmptyState
          icon={<AlertTriangle className="size-5" />}
          title="Couldn't load Solana pools"
          description={error}
          action={<button type="button" className="btn-primary" onClick={onRefresh}>Retry</button>}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table w-full min-w-[920px] text-sm">
            <thead>
              <tr className="text-left">
                <th className="px-4 py-3 font-medium">Token Pair</th>
                <SortHeader label="Price (USD)" sortKey="price" sort={sort} onSort={onSort} className="text-right" />
                <SortHeader label="1h %" sortKey="change1h" sort={sort} onSort={onSort} className="text-right" />
                <SortHeader label="24h %" sortKey="change24h" sort={sort} onSort={onSort} className="text-right" />
                <SortHeader label="24h Volume" sortKey="volume" sort={sort} onSort={onSort} className="text-right" />
                <SortHeader label="Liquidity" sortKey="liquidity" sort={sort} onSort={onSort} className="text-right" />
                <SortHeader label="Risk" sortKey="risk" sort={sort} onSort={onSort} className="text-center" />
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && pools.length === 0
                ? Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i}>
                      <td className="px-4 py-3.5"><div className="flex items-center gap-3"><div className="skeleton size-7 rounded-full" /><div className="space-y-1.5"><div className="skeleton h-3.5 w-24" /><div className="skeleton h-3 w-16" /></div></div></td>
                      {Array.from({ length: 7 }).map((__, j) => (
                        <td key={j} className="px-3 py-3.5"><div className="skeleton ml-auto h-3.5 w-16" /></td>
                      ))}
                    </tr>
                  ))
                : pager.pageItems.map((pool) => {
                    const watched = has(pool.baseToken.address);
                    return (
                      <tr key={pool.id}>
                        <td className="px-4 py-3">
                          <Link href={`/token/${pool.address}`} className="flex items-center gap-3 text-left" aria-label={`Open ${pool.baseToken.symbol}/${pool.quoteSymbol} details`}>
                            <TokenAvatar src={pool.baseToken.imageUrl} symbol={pool.baseToken.symbol} size={34} />
                            <span className="min-w-0">
                              <span className="flex items-center gap-2">
                                <span className="max-w-[140px] truncate font-medium text-white">{pool.baseToken.symbol}</span>
                                <span className="text-zinc-500">/ {pool.quoteSymbol}</span>
                              </span>
                              <span className="mt-0.5 flex items-center gap-1.5">
                                <DexBadge label={pool.dexLabel} dexId={pool.dexId} />
                                {compactAge(pool.createdAt, now) && (
                                  <span className="font-mono text-[10px] text-zinc-500" title={pool.createdAt ? `Pool created ${new Date(pool.createdAt).toLocaleString()}` : undefined}>
                                    {compactAge(pool.createdAt, now)}
                                  </span>
                                )}
                                {pool.sources.includes("new") && <span className="text-[10px] font-medium text-sky-300">NEW</span>}
                                {pool.sources.includes("trending") && <Flame className="size-3 text-orange-400" aria-label="Trending" />}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-white">{formatPrice(pool.priceUsd)}</td>
                        <td className={cn("px-3 py-3 text-right font-mono tabular-nums", changeColor(pool.change1h))}>{formatPct(pool.change1h)}</td>
                        <td className={cn("px-3 py-3 text-right font-mono tabular-nums", changeColor(pool.change24h))}>{formatPct(pool.change24h)}</td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-200">{formatUsdCompact(pool.volume24h)}</td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-200">{formatUsdCompact(pool.liquidityUsd)}</td>
                        <td className="px-3 py-3 text-center"><RiskBadge score={pool.risk.score} tier={pool.risk.tier} /></td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <Link href={`/token/${pool.address}`} className="btn-ghost">
                              Inspect
                            </Link>
                            <button
                              type="button"
                              className={cn("btn-ghost !p-1.5", watched && "border-violet-500/40 text-violet-300")}
                              aria-pressed={watched}
                              aria-label={watched ? `Remove ${pool.baseToken.symbol} from watchlist` : `Add ${pool.baseToken.symbol} to watchlist`}
                              title={watched ? "Remove from watchlist" : "Add to watchlist"}
                              onClick={() =>
                                toggle({ mint: pool.baseToken.address, symbol: pool.baseToken.symbol, name: pool.baseToken.name, imageUrl: pool.baseToken.imageUrl })
                              }
                            >
                              {watched ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
          {!loading && rows.length === 0 && (
            <EmptyState icon={<Search className="size-5" />} title="No pools match" description="Try a different filter or search term." />
          )}
          <Pagination
            page={pager.page}
            pageCount={pager.pageCount}
            pageSize={pager.pageSize}
            total={pager.total}
            start={pager.start}
            onPageChange={pager.setPage}
            onPageSizeChange={pager.setPageSize}
            itemLabel="pools"
          />
        </div>
      )}
      <DataAttribution onchain className="border-t border-white/[0.06] px-4 py-3" />
    </section>
  );
}
