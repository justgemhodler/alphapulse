"use client";

import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { BookmarkX, CloudDownload, Droplets, ExternalLink, Fingerprint, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import {
  buildWatchlistDigest,
  buildWatchlistMemoV1,
  MAX_MEMO_BYTES,
  memoByteLength,
  sendMemoTransaction,
  solscanTxUrl,
  storeWatchlistBackup,
  type WatchlistCoin,
} from "@/lib/solana";
import { cn, shortAddress } from "@/lib/utils";
import { CopyButton, EmptyState, TokenAvatar } from "./ui";
import { useWatchlist } from "./WatchlistProvider";

type Status =
  | { kind: "idle" }
  | { kind: "working"; message: string }
  | { kind: "success"; message: string; signature?: string }
  | { kind: "error"; message: string };

type Mode = "full" | "digest";

const SOLANA_FAUCET_URL = "https://faucet.solana.com/";

/** Placeholder used to size the memo before a wallet is connected (same length as a real address). */
const ADDRESS_PLACEHOLDER = "W".repeat(44);

function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/user rejected|rejected the request|denied/i.test(raw)) return "Request was rejected in your wallet.";
  if (/insufficient|no record of a prior credit|0x1\b/i.test(raw)) return "Not enough Devnet SOL to pay the fee. Click Airdrop to get free SOL from faucet.solana.com.";
  if (/410|faucet is closed/i.test(raw)) return "The public Devnet RPC faucet is closed — get free test SOL at faucet.solana.com, then retry.";
  if (/429|too many|airdrop.*limit|faucet/i.test(raw)) return "Devnet faucet is rate-limited. Try again shortly or use faucet.solana.com.";
  if (/too large|exceeds|1232/i.test(raw)) return "The memo is too large for one transaction — remove a few tokens or switch to Digest only.";
  return raw.length > 180 ? `${raw.slice(0, 180)}…` : raw;
}

const dateOf = (unix: number | null | undefined) => (unix ? new Date(unix * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");

export function WatchlistProofPanel() {
  const { items, proofs, remove, clear, addProof, remote, restoreFromDevnet, isRestored, restored, markCommitted } = useWatchlist();
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [mode, setMode] = useState<Mode>("full");
  const [preview, setPreview] = useState<{ key: string; memo: string; hash: string; bytes: number; fits: boolean } | null>(null);
  const [balance, setBalance] = useState<{ owner: string; sol: number } | null>(null);
  const [balanceNonce, setBalanceNonce] = useState(0);

  const owner = wallet.publicKey?.toBase58() ?? null;
  const coins: WatchlistCoin[] = items.map((i) => ({ symbol: i.symbol, mint: i.mint, label: i.name || i.symbol }));
  const coinsWithLogos: WatchlistCoin[] = items.map((i) => ({ symbol: i.symbol, mint: i.mint, label: i.name || i.symbol, imageUrl: i.imageUrl ?? null }));
  const previewKey = JSON.stringify({ m: mode, w: owner ?? "", c: [...coins].sort((a, b) => a.mint.localeCompare(b.mint)) });

  // Build the memo preview (readable V1 payload, or the legacy SHA-256 digest).
  useEffect(() => {
    let cancelled = false;
    const { m, w, c: parsed } = JSON.parse(previewKey) as { m: Mode; w: string; c: WatchlistCoin[] };
    if (parsed.length === 0) return;
    const job =
      m === "digest"
        ? buildWatchlistDigest(parsed.map((c) => c.mint)).then((d) => ({ memo: d.memo, hash: d.hash, bytes: memoByteLength(d.memo), fits: true }))
        : buildWatchlistMemoV1(w || ADDRESS_PLACEHOLDER, parsed, Math.floor(Date.now() / 1000));
    job.then((r) => !cancelled && setPreview({ key: previewKey, ...r })).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [previewKey]);

  useEffect(() => {
    if (!wallet.publicKey) return;
    let cancelled = false;
    const key = wallet.publicKey;
    connection
      .getBalance(key)
      .then((lamports) => !cancelled && setBalance({ owner: key.toBase58(), sol: lamports / 1e9 }))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [wallet.publicKey, connection, balanceNonce]);

  const current = preview && preview.key === previewKey && items.length > 0 ? preview : null;
  const currentBalance = balance && balance.owner === owner ? balance.sol : null;
  const busy = status.kind === "working";
  const avgCoinBytes = current && coins.length ? Math.max(40, (current.bytes - 200) / coins.length) : 70;
  const overBy = current && !current.fits ? Math.ceil((current.bytes - MAX_MEMO_BYTES) / avgCoinBytes) : 0;
  const remoteDiffers =
    remote.status === "found" &&
    !isRestored &&
    (items.length !== remote.data.coins.length || !remote.data.coins.every((c) => items.some((i) => i.mint === c.mint)));

  async function commit() {
    if (!wallet.publicKey || items.length === 0) return;
    const signerKey = wallet.publicKey;
    const walletAddress = signerKey.toBase58();
    const committedAt = Math.floor(Date.now() / 1000);
    const built =
      mode === "full"
        ? await buildWatchlistMemoV1(walletAddress, coins, committedAt)
        : await buildWatchlistDigest(coins.map((c) => c.mint)).then((d) => ({ memo: d.memo, hash: d.hash, bytes: memoByteLength(d.memo), fits: true }));
    if (!built.fits) {
      setStatus({ kind: "error", message: `Memo is ${built.bytes} bytes (limit ${MAX_MEMO_BYTES}). Remove a few tokens or switch to Digest only.` });
      return;
    }
    setStatus({ kind: "working", message: "Backing up the watchlist…" });
    // Content-addressed backup: lets digest-only commits (and logos) be restored on any device.
    const backedUp = await storeWatchlistBackup(built.hash, walletAddress, coinsWithLogos);
    if (!backedUp && mode === "digest") {
      setStatus({ kind: "error", message: "Couldn't back up the watchlist, so a digest-only commit wouldn't be restorable. Retry, or use Full watchlist." });
      return;
    }
    setStatus({ kind: "working", message: "Approve the Memo transaction in your wallet…" });
    try {
      const signature = await sendMemoTransaction(
        connection,
        { publicKey: signerKey, signTransaction: wallet.signTransaction, sendTransaction: wallet.sendTransaction },
        built.memo,
      );
      addProof({ signature, hash: built.hash, mintCount: items.length, wallet: walletAddress, createdAt: Date.now(), mode });
      markCommitted({ signature, wallet: walletAddress, committedAt, coins: coinsWithLogos, hash: built.hash, blockTime: committedAt, rawMemo: built.memo, source: mode === "full" ? "memo" : "backend" });
      setStatus({
        kind: "success",
        message:
          mode === "full"
            ? "Watchlist saved on Solana Devnet — it will restore automatically when this wallet reconnects."
            : "SHA-256 digest committed on Devnet; the list is backed up by hash and restores (hash-verified) when this wallet reconnects.",
        signature,
      });
      setBalanceNonce((n) => n + 1);
    } catch (err) {
      setStatus({ kind: "error", message: friendlyError(err) });
    }
  }

  /**
   * The public RPC airdrop is closed on Devnet, so send users to the official faucet:
   * copy their address, open faucet.solana.com, and refresh the balance when they return.
   */
  async function airdrop() {
    if (!wallet.publicKey) return;
    const address = wallet.publicKey.toBase58();
    let copied = false;
    try {
      await navigator.clipboard.writeText(address);
      copied = true;
    } catch {
      /* clipboard blocked — the address is shown in the message */
    }
    window.open(SOLANA_FAUCET_URL, "_blank", "noopener,noreferrer");
    setStatus({
      kind: "success",
      message: copied
        ? `Wallet address copied. On faucet.solana.com choose Devnet, paste it, and request SOL — your balance updates when you return.`
        : `Open faucet.solana.com, choose Devnet and paste ${address} to request SOL.`,
    });
    const onFocus = () => {
      setBalanceNonce((n) => n + 1);
      window.removeEventListener("focus", onFocus);
    };
    window.addEventListener("focus", onFocus);
  }

  return (
    <section className="card flex flex-col" aria-labelledby="proof-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] p-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-violet-300" />
          <h2 id="proof-title" className="font-medium text-white">Watchlist &amp; On-Chain Proof</h2>
          <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] text-zinc-400">{items.length}</span>
        </div>
        {items.length > 0 && (
          <button type="button" onClick={clear} className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-red-400">
            <Trash2 className="size-3.5" /> Clear
          </button>
        )}
        {/* Devnet sync status */}
        <div className="w-full" aria-live="polite">
          {isRestored && restored ? (
            <a
              href={solscanTxUrl(restored.signature)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:border-emerald-400/50"
              title={`Restored from transaction ${restored.signature}`}
            >
              <CloudDownload className="size-3.5" /> Restored from Devnet · {dateOf(restored.blockTime)}
              <ExternalLink className="size-3" />
            </a>
          ) : remote.status === "loading" ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
              <Loader2 className="size-3 animate-spin" /> Checking Devnet for a saved watchlist…
            </span>
          ) : remote.status === "none" ? (
            <span className="text-[11px] text-zinc-500">No watchlist saved on Devnet for this wallet yet.</span>
          ) : remote.status === "error" ? (
            <span className="text-[11px] text-amber-300/80">Couldn&apos;t reach Devnet to check for a saved watchlist.</span>
          ) : null}
        </div>
        {remoteDiffers && remote.status === "found" && (
          <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-violet-500/25 bg-violet-500/[0.06] px-3 py-2 text-xs text-violet-100">
            <span>
              Devnet has a saved watchlist ({remote.data.coins.length} coins · {dateOf(remote.data.blockTime)}).
            </span>
            <button type="button" onClick={restoreFromDevnet} className="inline-flex shrink-0 items-center gap-1 font-medium text-violet-200 hover:text-white">
              <CloudDownload className="size-3.5" /> Restore
            </button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<BookmarkX className="size-5" />}
          title="Your watchlist is empty"
          description="Bookmark tokens from the Screener or from scan results, then save them on-chain. Connect the same wallet anywhere to restore them."
        />
      ) : (
        <ul className="max-h-72 divide-y divide-white/[0.06] overflow-y-auto">
          {items.map((item) => (
            <li key={item.mint} className="flex items-center gap-3 px-4 py-2.5">
              <TokenAvatar src={item.imageUrl} symbol={item.symbol} size={24} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-white">{item.symbol}</div>
                <div className="font-mono text-[11px] text-zinc-500">{shortAddress(item.mint, 6)}</div>
              </div>
              <button type="button" onClick={() => remove(item.mint)} className="rounded-md p-1 text-zinc-500 hover:bg-white/5 hover:text-red-400" aria-label={`Remove ${item.symbol}`}>
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto space-y-3 border-t border-white/[0.08] p-4">
        {/* Payload mode */}
        <div className="tab-group w-full" role="radiogroup" aria-label="Memo payload">
          {(
            [
              { id: "full", label: "Full watchlist", hint: "Readable & restorable" },
              { id: "digest", label: "Digest only", hint: "SHA-256 on-chain, list backed up by hash" },
            ] as const
          ).map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} data-active={mode === m.id} onClick={() => setMode(m.id)} className="tab flex-1 justify-center" title={m.hint}>
              {m.label}
            </button>
          ))}
        </div>

        <div className={cn("rounded-lg border bg-white/[0.02] p-3", current && !current.fits ? "border-red-500/40" : "border-white/[0.08]")}>
          <div className="flex items-center justify-between gap-2">
            <span className="stat-label flex items-center gap-1.5">
              <Fingerprint className="size-3.5" /> {mode === "full" ? "Memo payload · V1" : "SHA-256 Memo"}
            </span>
            <span className="flex items-center gap-1">
              {current && (
                <span className={cn("font-mono text-[10px]", current.fits ? "text-zinc-500" : "text-red-400")}>
                  {current.bytes}/{MAX_MEMO_BYTES} B
                </span>
              )}
              {current && <CopyButton value={current.memo} label="Copy memo" />}
            </span>
          </div>
          <p className="mt-1.5 max-h-28 overflow-y-auto break-all font-mono text-[11px] leading-relaxed text-zinc-300">
            {current ? (
              current.memo.replace(ADDRESS_PLACEHOLDER, "<your-wallet>")
            ) : (
              <span className="text-zinc-600">{mode === "full" ? "ALPHAPULSE_WL_V1:{wallet, coins…}" : "ALPHAPULSE_WATCHLIST:<sha256>"} — add tokens to build the memo</span>
            )}
          </p>
          {current && mode === "full" && <p className="mt-1.5 truncate font-mono text-[10px] text-zinc-500">sha256 {current.hash}</p>}
          {current && !current.fits && (
            <p className="mt-2 text-xs text-red-300">
              Too many tokens for one Solana memo. Remove about {overBy} token{overBy === 1 ? "" : "s"}, or switch to <b>Digest only</b> (fixed 85 bytes; the list is backed up by hash).
            </p>
          )}
        </div>

        {wallet.publicKey ? (
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              Devnet wallet <span className="font-mono text-zinc-200">{shortAddress(wallet.publicKey.toBase58())}</span>
            </span>
            <span className="font-mono text-zinc-200">
              {currentBalance === null ? "—" : `${currentBalance >= 0.01 ? currentBalance.toFixed(3) : currentBalance.toFixed(6)} SOL`}
            </span>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          {wallet.publicKey ? (
            <>
              <button type="button" className="btn-primary flex-1" disabled={!current || !current.fits || busy} onClick={commit}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                Commit Watchlist On-Chain (Devnet)
              </button>
              <button type="button" className="btn-ghost" disabled={busy} onClick={airdrop} title="Copy your address and open faucet.solana.com (Devnet)">
                <Droplets className="size-4" /> Airdrop
              </button>
            </>
          ) : (
            <button type="button" className="btn-primary flex-1" onClick={() => setVisible(true)}>
              Connect Wallet ⚡ to Commit or Restore
            </button>
          )}
        </div>

        {status.kind !== "idle" && (
          <div
            role="status"
            className={cn(
              "rounded-lg border px-3 py-2 text-xs",
              status.kind === "working" && "border-white/[0.08] text-zinc-300",
              status.kind === "success" && "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-300",
              status.kind === "error" && "border-red-500/25 bg-red-500/[0.06] text-red-300",
            )}
          >
            {status.message}
            {status.kind === "success" && status.signature && (
              <a href={solscanTxUrl(status.signature)} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1 font-mono text-emerald-200 underline-offset-2 hover:underline">
                {shortAddress(status.signature, 10)} <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        )}

        {proofs.length > 0 && (
          <div>
            <div className="stat-label mb-1.5">Recent proofs</div>
            <ul className="space-y-1">
              {proofs.slice(0, 5).map((p) => (
                <li key={p.signature} className="flex items-center justify-between gap-2 text-xs">
                  <a href={solscanTxUrl(p.signature)} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-mono text-violet-300 hover:text-violet-200">
                    {shortAddress(p.signature, 8)} <ExternalLink className="size-3" />
                  </a>
                  <span className="text-zinc-500">
                    {p.mode === "digest" ? "digest" : `${p.mintCount} coins`} · {new Date(p.createdAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
