"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { AlertTriangle, Bookmark, BookmarkCheck, ExternalLink, Loader2, Radar, ScanSearch, Wallet } from "lucide-react";
import { getTokensMulti, type TokenMarketData } from "@/lib/coingecko";
import { calculatePoolRiskScore, type RiskResult } from "@/lib/riskEngine";
import {
  getConnection,
  getWalletHoldings,
  parsePublicKey,
  solscanAccountUrl,
  solscanTokenUrl,
  WRAPPED_SOL_MINT,
  type SolanaNetwork,
} from "@/lib/solana";
import { cn, formatAmount, formatPrice, formatUsdCompact, shortAddress } from "@/lib/utils";
import { CopyButton, DataAttribution, EmptyState, KpiCard, PageContainer, RiskBadge, TokenAvatar } from "@/components/ui";
import { useWatchlist } from "@/components/WatchlistProvider";
import { WatchlistProofPanel } from "@/components/WatchlistProofPanel";
import { Pagination, usePagination } from "@/components/Pagination";
import { AiAnalysisCard } from "@/components/AiAnalysisCard";
import { useAiAnalysis } from "@/hooks/useAiAnalysis";

const SAMPLE_WALLETS = [
  { label: "Sample wallet A", address: "GThUX1Atko4tqhN2NaiTazWSeFWMuiUvfFnyJyUghFMJ" },
  { label: "Sample wallet B", address: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY" },
];

/** Liquid blue-chip mints are priced first so they're never dropped by the enrichment cap. */
const PRIORITY_MINTS = new Set([
  WRAPPED_SOL_MINT,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF
  "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", // JTO
  "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", // PYTH
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
]);

const STABLECOIN_MINTS = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX", // USDH
]);

/** Max mints enriched per scan (5 × 30-address calls) to respect CoinGecko demo rate limits. */
const MAX_ENRICHED_MINTS = 150;
/** Holdings below this pool liquidity are treated as long-tail regardless of score. */
const LONG_TAIL_LIQUIDITY_USD = 100_000;

interface ScanRow {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
  liquidityUsd: number | null;
  risk: RiskResult | null;
  longTail: boolean;
}

interface ScanResult {
  owner: string;
  network: SolanaNetwork;
  rows: ScanRow[];
  holdingsCount: number;
  totalValue: number;
  longTailValue: number;
  unpriced: number;
  skipped: number;
  failedChunks: number;
}

type ScanState = { kind: "idle" } | { kind: "scanning"; step: string } | { kind: "error"; message: string } | { kind: "done"; result: ScanResult };

async function scanWallet(address: string, network: SolanaNetwork, onStep: (s: string) => void): Promise<ScanResult> {
  const owner = parsePublicKey(address);
  if (!owner) throw new Error("That doesn't look like a valid Solana address.");

  onStep(`Reading SPL token accounts on ${network === "devnet" ? "Devnet" : "Mainnet-Beta"}…`);
  const connection = getConnection(network);
  let holdings;
  try {
    holdings = await getWalletHoldings(connection, owner);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(/403|429|forbidden|too many/i.test(msg) ? "The Solana RPC rate-limited this request. Wait a moment and retry." : `RPC error: ${msg}`);
  }

  const ordered = [...holdings].sort((a, b) => Number(PRIORITY_MINTS.has(b.mint)) - Number(PRIORITY_MINTS.has(a.mint)));
  const toEnrich = network === "mainnet-beta" ? ordered.slice(0, MAX_ENRICHED_MINTS) : [];
  const skipped = network === "mainnet-beta" ? Math.max(0, ordered.length - MAX_ENRICHED_MINTS) : 0;

  let market = new Map<string, TokenMarketData>();
  let failedChunks = 0;
  if (toEnrich.length > 0) {
    onStep(`Pricing ${toEnrich.length} mints via CoinGecko On-Chain API…`);
    const res = await getTokensMulti(toEnrich.map((h) => h.mint));
    market = new Map(res.tokens.map((t) => [t.address, t]));
    failedChunks = res.failedChunks;
  }

  const rows: ScanRow[] = ordered.map((h) => {
    const m = market.get(h.mint);
    const priceUsd = m?.priceUsd ?? null;
    const valueUsd = priceUsd !== null ? priceUsd * h.amount : null;
    const risk = m ? calculatePoolRiskScore({ liquidityUsd: m.liquidityUsd, volume24hUsd: m.volume24h }) : null;
    const longTail = risk !== null && (risk.tier === "HIGH" || (m?.liquidityUsd ?? 0) < LONG_TAIL_LIQUIDITY_USD);
    return {
      mint: h.mint,
      symbol: m?.symbol ?? (h.mint === WRAPPED_SOL_MINT ? "SOL" : shortAddress(h.mint, 4)),
      name: m?.name ?? (h.mint === WRAPPED_SOL_MINT ? "Solana" : "Unknown token"),
      imageUrl: m?.imageUrl ?? null,
      amount: h.amount,
      priceUsd,
      valueUsd,
      liquidityUsd: m?.liquidityUsd ?? null,
      risk,
      longTail,
    };
  });

  rows.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  const totalValue = rows.reduce((s, r) => s + (r.valueUsd ?? 0), 0);
  const longTailValue = rows.reduce((s, r) => s + (r.longTail ? (r.valueUsd ?? 0) : 0), 0);

  return {
    owner: owner.toBase58(),
    network,
    rows,
    holdingsCount: holdings.length,
    totalValue,
    longTailValue,
    unpriced: rows.filter((r) => r.priceUsd === null).length,
    skipped,
    failedChunks,
  };
}

export default function ScannerPage() {
  const { publicKey } = useWallet();
  const { has, toggle } = useWatchlist();
  const [network, setNetwork] = useState<SolanaNetwork>("mainnet-beta");
  const [address, setAddress] = useState("");
  const [state, setState] = useState<ScanState>({ kind: "idle" });
  const [showUnpriced, setShowUnpriced] = useState(false);

  async function run(addr: string, net: SolanaNetwork = network) {
    setAddress(addr);
    setState({ kind: "scanning", step: "Starting scan…" });
    pager.setPage(1);
    try {
      const result = await scanWallet(addr, net, (step) => setState({ kind: "scanning", step }));
      setState({ kind: "done", result });
    } catch (err) {
      setState({ kind: "error", message: err instanceof Error ? err.message : "Scan failed" });
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (address.trim()) void run(address.trim());
  }

  const result = state.kind === "done" ? state.result : null;
  const exposurePct = result && result.totalValue > 0 ? (result.longTailValue / result.totalValue) * 100 : null;
  const visibleRows = useMemo(() => {
    if (!result) return [];
    return showUnpriced ? result.rows : result.rows.filter((r) => r.priceUsd !== null);
  }, [result, showUnpriced]);
  const pager = usePagination(visibleRows, 25);
  const topRisk = useMemo(
    () => result?.rows.filter((r) => r.risk && (r.valueUsd ?? 0) > 1).sort((a, b) => (b.risk?.score ?? 0) - (a.risk?.score ?? 0))[0] ?? null,
    [result],
  );
  const scanning = state.kind === "scanning";

  // Portfolio payload for the AI analyst (no wallet address is sent).
  const aiData = useMemo(() => {
    if (!result || result.network !== "mainnet-beta" || result.totalValue <= 0) return null;
    const priced = result.rows.filter((r) => (r.valueUsd ?? 0) > 0);
    const share = (v: number) => (v / result.totalValue) * 100;
    const stableValue = priced.filter((r) => STABLECOIN_MINTS.has(r.mint)).reduce((s, r) => s + (r.valueUsd ?? 0), 0);
    const solValue = priced.filter((r) => r.mint === WRAPPED_SOL_MINT).reduce((s, r) => s + (r.valueUsd ?? 0), 0);
    const tierCounts = { LOW: 0, MODERATE: 0, HIGH: 0 };
    priced.forEach((r) => r.risk && (tierCounts[r.risk.tier] += 1));
    return {
      totalValueUsd: result.totalValue,
      holdingsCount: result.holdingsCount,
      pricedCount: result.rows.length - result.unpriced,
      unpricedCount: result.unpriced,
      longTailExposurePct: share(result.longTailValue),
      stablecoinSharePct: share(stableValue),
      solSharePct: share(solValue),
      topHoldingSharePct: priced[0] ? share(priced[0].valueUsd ?? 0) : 0,
      riskTierCounts: tierCounts,
      topHoldings: priced.slice(0, 12).map((r) => ({
        symbol: r.symbol,
        name: r.name,
        valueUsd: r.valueUsd,
        sharePct: share(r.valueUsd ?? 0),
        liquidityUsd: r.liquidityUsd,
        riskScore: r.risk?.score ?? null,
        riskTier: r.risk?.tier ?? null,
        longTail: r.longTail,
      })),
      engineRisk: { longTailRule: "HIGH risk tier or pool liquidity < $100K", longTailValueUsd: result.longTailValue },
    };
  }, [result]);
  const ai = useAiAnalysis("wallet", "Solana wallet portfolio", aiData);

  return (
    <PageContainer className="space-y-8 pt-10 sm:pt-14">
      <div className="space-y-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-zinc-300">
          <Radar className="size-3.5 text-violet-300" /> On-chain exposure audit
        </span>
        <h1 className="font-heading text-3xl font-medium tracking-tight text-white sm:text-4xl">
          Wallet <span className="gradient-text">Long-Tail Exposure</span> Scanner
        </h1>
        <p className="max-w-2xl text-zinc-400">
          Connect a wallet or paste any public Solana address. AlphaPulse reads SPL balances over RPC, prices every mint with CoinGecko&apos;s
          on-chain API, and measures how much of the portfolio sits in thin, high-risk tokens.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          {/* Scan form */}
          <form onSubmit={onSubmit} className="card space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="tab-group" role="radiogroup" aria-label="Network">
                {(
                  [
                    { id: "mainnet-beta", label: "Mainnet-Beta · Read-Only" },
                    { id: "devnet", label: "Devnet" },
                  ] as const
                ).map((n) => (
                  <button key={n.id} type="button" role="radio" aria-checked={network === n.id} data-active={network === n.id} className="tab" onClick={() => setNetwork(n.id)}>
                    {n.label}
                  </button>
                ))}
              </div>
              {publicKey && (
                <button type="button" className="btn-ghost" onClick={() => void run(publicKey.toBase58())} disabled={scanning}>
                  <Wallet className="size-3.5" /> Scan connected wallet
                </button>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Paste a public Solana wallet address…"
                className="input font-mono text-[13px]"
                spellCheck={false}
                autoComplete="off"
                aria-label="Solana wallet address"
              />
              <button type="submit" className="btn-primary shrink-0" disabled={scanning || !address.trim()}>
                {scanning ? <Loader2 className="size-4 animate-spin" /> : <ScanSearch className="size-4" />}
                Scan Wallet
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span>Try a sample:</span>
              {SAMPLE_WALLETS.map((s) => (
                <button
                  key={s.address}
                  type="button"
                  disabled={scanning}
                  onClick={() => {
                    setNetwork("mainnet-beta");
                    void run(s.address, "mainnet-beta");
                  }}
                  className="rounded-md border border-white/[0.08] bg-white/[0.02] px-2 py-1 text-zinc-300 hover:border-violet-500/40 hover:text-white disabled:opacity-50"
                >
                  {s.label} <span className="font-mono text-zinc-500">{shortAddress(s.address)}</span>
                </button>
              ))}
            </div>
          </form>

          {/* Summary */}
          {(result || scanning) && (
            <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Scan summary">
              <KpiCard label="Total Scanned Value" loading={scanning} value={result ? formatUsdCompact(result.totalValue) : "—"} sub={<span className="text-zinc-500">{result?.holdingsCount ?? 0} holdings</span>} />
              <KpiCard
                label="Long-Tail Exposure"
                loading={scanning}
                value={
                  <span className={exposurePct === null ? "text-zinc-400" : exposurePct >= 40 ? "text-red-400" : exposurePct >= 15 ? "text-amber-400" : "text-emerald-400"}>
                    {exposurePct === null ? "—" : `${exposurePct.toFixed(1)}%`}
                  </span>
                }
                sub={<span className="text-zinc-500">{result ? formatUsdCompact(result.longTailValue) : "—"} at risk</span>}
              />
              <KpiCard
                label="Priced Tokens"
                loading={scanning}
                value={result ? `${result.rows.length - result.unpriced}/${result.rows.length}` : "—"}
                sub={<span className="text-zinc-500">via CoinGecko On-Chain</span>}
              />
              <KpiCard
                label="Riskiest Holding"
                loading={scanning}
                value={topRisk ? <span className="flex items-center gap-2 font-sans text-lg">{topRisk.symbol} {topRisk.risk && <RiskBadge score={topRisk.risk.score} tier={topRisk.risk.tier} />}</span> : "—"}
                sub={<span className="text-zinc-500">{topRisk ? formatUsdCompact(topRisk.valueUsd) : "No priced holdings"}</span>}
              />
            </section>
          )}

          {/* AI portfolio analysis */}
          {aiData && (
            <AiAnalysisCard
              title="AI Portfolio Analysis"
              result={ai.result}
              loading={ai.loading}
              error={ai.error}
              onRetry={ai.retry}
              fallback={
                <ul className="space-y-2 text-sm text-zinc-300">
                  <li>
                    <span className="font-medium text-white">Long-tail exposure: </span>
                    {aiData.longTailExposurePct.toFixed(1)}% of priced value sits in high-risk or thin-liquidity tokens.
                  </li>
                  <li>
                    <span className="font-medium text-white">Concentration: </span>
                    the largest holding is {aiData.topHoldingSharePct.toFixed(1)}% of the portfolio; stablecoins are {aiData.stablecoinSharePct.toFixed(1)}%.
                  </li>
                  {aiData.unpricedCount > 0 && (
                    <li>
                      <span className="font-medium text-white">Unknown tokens: </span>
                      {aiData.unpricedCount} unpriced mints — likely spam airdrops. Don&apos;t interact with them.
                    </li>
                  )}
                </ul>
              }
            />
          )}

          {/* Results */}
          <section className="card overflow-hidden" aria-live="polite">
            {state.kind === "idle" && (
              <EmptyState icon={<ScanSearch className="size-5" />} title="No wallet scanned yet" description="Paste an address, connect your wallet, or try one of the sample wallets above." />
            )}
            {state.kind === "scanning" && (
              <div className="flex items-center justify-center gap-3 px-6 py-14 text-sm text-zinc-400">
                <Loader2 className="size-4 animate-spin text-violet-300" /> {state.step}
              </div>
            )}
            {state.kind === "error" && (
              <EmptyState
                icon={<AlertTriangle className="size-5 text-red-400" />}
                title="Scan failed"
                description={state.message}
                action={address ? <button type="button" className="btn-primary" onClick={() => void run(address)}>Retry</button> : undefined}
              />
            )}
            {result && (
              <>
                <div className="flex flex-col gap-2 border-b border-white/[0.08] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-2 text-sm">
                    <span className="text-zinc-400">Owner</span>
                    <a href={solscanAccountUrl(result.owner, result.network)} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-mono text-zinc-200 hover:text-white">
                      {shortAddress(result.owner, 6)} <ExternalLink className="size-3" />
                    </a>
                    <CopyButton value={result.owner} label="Copy owner address" />
                    <span className="rounded border border-white/[0.08] px-1.5 py-px text-[10px] uppercase tracking-wide text-zinc-400">{result.network}</span>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-zinc-400">
                    <input type="checkbox" checked={showUnpriced} onChange={(e) => {
                        setShowUnpriced(e.target.checked);
                        pager.setPage(1);
                      }} className="accent-violet-500" />
                    Show unpriced ({result.unpriced})
                  </label>
                </div>

                {(result.network === "devnet" || result.skipped > 0 || result.failedChunks > 0) && (
                  <div className="space-y-1 border-b border-white/[0.08] bg-amber-500/[0.04] px-4 py-2.5 text-xs text-amber-200/90">
                    {result.network === "devnet" && <p>Devnet mints aren&apos;t indexed by CoinGecko, so balances are shown unpriced.</p>}
                    {result.skipped > 0 && <p>{result.skipped} additional mints were not priced (per-scan cap of {MAX_ENRICHED_MINTS} protects the API rate limit).</p>}
                    {result.failedChunks > 0 && <p>{result.failedChunks} pricing batch(es) were rate-limited; some values may be missing. Retry in a minute.</p>}
                  </div>
                )}

                {visibleRows.length === 0 ? (
                  <EmptyState
                    icon={<Wallet className="size-5" />}
                    title={result.rows.length === 0 ? "No token balances found" : "No priced tokens"}
                    description={result.rows.length === 0 ? "This wallet holds no SPL tokens or SOL on this network." : "Enable “Show unpriced” to see all balances."}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="data-table w-full min-w-[760px] text-sm">
                      <thead>
                        <tr className="text-left">
                          <th className="px-4 py-3">Token</th>
                          <th className="px-3 py-3 text-right">Balance</th>
                          <th className="px-3 py-3 text-right">Price</th>
                          <th className="px-3 py-3 text-right">Value</th>
                          <th className="px-3 py-3 text-right">Liquidity</th>
                          <th className="px-3 py-3 text-center">Risk</th>
                          <th className="px-4 py-3 text-right">Watch</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pager.pageItems.map((row) => {
                          const watched = has(row.mint);
                          return (
                            <tr key={row.mint}>
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-3">
                                  <TokenAvatar src={row.imageUrl} symbol={row.symbol} />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="max-w-[140px] truncate font-medium text-white">{row.symbol}</span>
                                      {row.longTail && <span className="rounded bg-red-500/10 px-1.5 py-px text-[10px] font-semibold text-red-400">LONG-TAIL</span>}
                                    </div>
                                    <a href={solscanTokenUrl(row.mint)} target="_blank" rel="noreferrer" className="font-mono text-[11px] text-zinc-500 hover:text-zinc-300">
                                      {shortAddress(row.mint, 5)}
                                    </a>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-200">{formatAmount(row.amount)}</td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-200">{formatPrice(row.priceUsd)}</td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-white">{formatUsdCompact(row.valueUsd)}</td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-400">{formatUsdCompact(row.liquidityUsd)}</td>
                              <td className="px-3 py-2.5 text-center">{row.risk ? <RiskBadge score={row.risk.score} tier={row.risk.tier} /> : <span className="text-zinc-600">—</span>}</td>
                              <td className="px-4 py-2.5 text-right">
                                <button
                                  type="button"
                                  className={cn("btn-ghost !p-1.5", watched && "border-violet-500/40 text-violet-300")}
                                  aria-pressed={watched}
                                  aria-label={watched ? `Remove ${row.symbol} from watchlist` : `Add ${row.symbol} to watchlist`}
                                  onClick={() => toggle({ mint: row.mint, symbol: row.symbol, name: row.name, imageUrl: row.imageUrl })}
                                >
                                  {watched ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <Pagination
                      page={pager.page}
                      pageCount={pager.pageCount}
                      pageSize={pager.pageSize}
                      total={pager.total}
                      start={pager.start}
                      onPageChange={pager.setPage}
                      onPageSizeChange={pager.setPageSize}
                      itemLabel="holdings"
                    />
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <WatchlistProofPanel />
        </div>
      </div>
      <DataAttribution onchain className="mt-4" />
    </PageContainer>
  );
}
