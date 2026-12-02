"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Bookmark, CloudDownload, ExternalLink, Link2, Loader2, Trash2 } from "lucide-react";
import { getTokensMulti, type TokenMarketData } from "@/lib/coingecko";
import { calculatePoolRiskScore } from "@/lib/riskEngine";
import { solscanTokenUrl, solscanTxUrl } from "@/lib/solana";
import { formatPrice, formatUsdCompact, shortAddress } from "@/lib/utils";
import { useKeyedData } from "@/hooks/useKeyedData";
import { CopyButton, EmptyState, PageContainer, RiskBadge, TokenAvatar } from "@/components/ui";
import { useWatchlist } from "@/components/WatchlistProvider";
import { WatchlistProofPanel } from "@/components/WatchlistProofPanel";

const dateOf = (unix: number | null | undefined) => (unix ? new Date(unix * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");

function OnChainRecord() {
  const { remote, isRestored } = useWatchlist();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();

  return (
    <section className="card" aria-labelledby="onchain-title">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
        <h2 id="onchain-title" className="flex items-center gap-2 text-sm font-medium text-white">
          <Link2 className="size-4 text-violet-300" /> Latest On-Chain Record
        </h2>
        {remote.status === "found" && (
          <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">
            {remote.data.source === "memo" ? "Full memo" : "Digest · hash-verified"}
          </span>
        )}
      </div>
      <div className="space-y-3 p-4 text-sm">
        {!publicKey ? (
          <div className="space-y-3">
            <p className="text-zinc-400">Connect the wallet you committed with to load its latest watchlist from Solana Devnet.</p>
            <button type="button" className="btn-primary w-full" onClick={() => setVisible(true)}>
              Connect Wallet ⚡
            </button>
          </div>
        ) : remote.status === "loading" ? (
          <p className="flex items-center gap-2 text-zinc-400">
            <Loader2 className="size-4 animate-spin" /> Reading Devnet memos for {shortAddress(publicKey.toBase58())}…
          </p>
        ) : remote.status === "none" ? (
          <p className="text-zinc-400">No AlphaPulse watchlist has been committed by this wallet on Devnet yet.</p>
        ) : remote.status === "error" ? (
          <p className="text-amber-300/90">Couldn&apos;t reach Solana Devnet: {remote.message}</p>
        ) : remote.status === "found" ? (
          <>
            <div className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3">
              <div className="flex items-center justify-between">
                <span className="stat-label">Memo on Devnet</span>
                <CopyButton value={remote.data.rawMemo} label="Copy memo" />
              </div>
              <p className="mt-1.5 max-h-36 overflow-y-auto break-all font-mono text-[11px] leading-relaxed text-zinc-200">{remote.data.rawMemo}</p>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2">
                <dt className="stat-label">Committed</dt>
                <dd className="mt-1 font-mono text-zinc-200">{dateOf(remote.data.blockTime)}</dd>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2">
                <dt className="stat-label">Coins</dt>
                <dd className="mt-1 font-mono text-zinc-200">{remote.data.coins.length}</dd>
              </div>
              <div className="col-span-2 rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2">
                <dt className="stat-label">SHA-256</dt>
                <dd className="mt-1 truncate font-mono text-zinc-300" title={remote.data.hash}>
                  {remote.data.hash}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-2">
              <a href={solscanTxUrl(remote.data.signature)} target="_blank" rel="noreferrer" className="btn-ghost">
                View transaction <ExternalLink className="size-3.5" />
              </a>
              {isRestored && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                  <CloudDownload className="size-3.5" /> Current watchlist matches Devnet
                </span>
              )}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

export default function WatchlistPage() {
  const { items, remove } = useWatchlist();
  const mints = useMemo(() => items.map((i) => i.mint), [items]);
  const key = mints.length ? `wl:${[...mints].sort().join(",")}` : null;
  const market = useKeyedData(key, async (signal) => (await getTokensMulti(mints, signal)).tokens);
  const byMint = useMemo(() => new Map((market.data ?? []).map((t) => [t.address, t] as [string, TokenMarketData])), [market.data]);

  return (
    <PageContainer className="space-y-8 pt-10 sm:pt-14">
      <div className="space-y-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-zinc-300">
          <Bookmark className="size-3.5 text-violet-300" /> Saved on-chain
        </span>
        <h1 className="font-heading text-3xl font-medium tracking-tight text-white sm:text-4xl">
          Your <span className="gradient-text">Watchlist</span>
        </h1>
        <p className="max-w-2xl text-zinc-400">
          Tokens you bookmarked across AlphaPulse, priced live. Commit them to Solana Devnet and they follow your wallet to any browser or device.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <section className="card min-w-0 overflow-hidden lg:self-start">
          {items.length === 0 ? (
            <EmptyState
              icon={<Bookmark className="size-5" />}
              title="No tokens yet"
              description="Bookmark pools in the Screener or tokens in the Wallet Scanner. Connect a wallet that committed before to restore its list from Devnet."
              action={
                <Link href="/" className="btn-primary">
                  Open Screener
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="text-left">
                    <th className="px-4 py-3">Token</th>
                    <th className="px-3 py-3 text-right">Price</th>
                    <th className="px-3 py-3 text-right">Liquidity</th>
                    <th className="px-3 py-3 text-right">24h Volume</th>
                    <th className="px-3 py-3 text-center">Risk</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const m = byMint.get(item.mint);
                    const risk = m ? calculatePoolRiskScore({ liquidityUsd: m.liquidityUsd, volume24hUsd: m.volume24h }) : null;
                    const loading = market.loading && !m;
                    return (
                      <tr key={item.mint}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <TokenAvatar src={item.imageUrl ?? m?.imageUrl} symbol={item.symbol} size={32} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="max-w-[180px] truncate font-medium text-white">{item.symbol}</span>
                                <span className="max-w-[160px] truncate text-xs text-zinc-500">{item.name}</span>
                              </div>
                              <span className="flex items-center gap-0.5 font-mono text-[11px] text-zinc-500">
                                {shortAddress(item.mint, 6)} <CopyButton value={item.mint} label="Copy mint" className="!p-0.5" />
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-white">{loading ? <span className="skeleton ml-auto inline-block h-3.5 w-16" /> : formatPrice(m?.priceUsd ?? null)}</td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-200">{loading ? "…" : formatUsdCompact(m?.liquidityUsd ?? null)}</td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-200">{loading ? "…" : formatUsdCompact(m?.volume24h ?? null)}</td>
                        <td className="px-3 py-3 text-center">{risk ? <RiskBadge score={risk.score} tier={risk.tier} /> : <span className="text-zinc-600">—</span>}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {m?.topPoolAddress ? (
                              <Link href={`/token/${m.topPoolAddress}`} className="btn-ghost">
                                Inspect
                              </Link>
                            ) : (
                              <a href={solscanTokenUrl(item.mint)} target="_blank" rel="noreferrer" className="btn-ghost">
                                Solscan <ExternalLink className="size-3.5" />
                              </a>
                            )}
                            <button type="button" className="btn-ghost !p-1.5 hover:!text-red-400" onClick={() => remove(item.mint)} aria-label={`Remove ${item.symbol} from watchlist`}>
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {market.error && <p className="border-t border-white/[0.08] px-4 py-2.5 text-xs text-amber-300/80">Live prices are rate-limited right now — showing saved details.</p>}
            </div>
          )}
        </section>

        <div className="space-y-6 lg:sticky lg:top-20 lg:self-start">
          <OnChainRecord />
          <WatchlistProofPanel />
        </div>
      </div>
    </PageContainer>
  );
}
