/**
 * Solana helpers: SPL balance reader, Web Crypto SHA-256 watchlist hasher, and the
 * Devnet Memo transaction builder used for on-chain watchlist proofs.
 */

import {
  ComputeBudgetProgram,
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
  clusterApiUrl,
} from "@solana/web3.js";
import { Buffer } from "buffer";

export type SolanaNetwork = "devnet" | "mainnet-beta";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const TOKEN_2022_PROGRAM_ID = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
export const WATCHLIST_MEMO_PREFIX = "ALPHAPULSE_WATCHLIST:";

export const DEVNET_RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl("devnet");
/** Same-origin proxy to Alchemy mainnet (see src/app/api/solana/rpc/route.ts). The key stays server-side. */
export const MAINNET_RPC_PROXY_PATH = "/api/solana/rpc";

function mainnetRpcUrl(): string {
  // web3.js needs an absolute URL; in the browser use the current origin.
  if (typeof window !== "undefined") return `${window.location.origin}${MAINNET_RPC_PROXY_PATH}`;
  return clusterApiUrl("mainnet-beta");
}

export function rpcUrlFor(network: SolanaNetwork): string {
  return network === "devnet" ? DEVNET_RPC_URL : mainnetRpcUrl();
}

export function getConnection(network: SolanaNetwork): Connection {
  return new Connection(rpcUrlFor(network), "confirmed");
}

export function parsePublicKey(value: string): PublicKey | null {
  try {
    const trimmed = value.trim();
    if (trimmed.length < 32 || trimmed.length > 44) return null;
    return new PublicKey(trimmed);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------------------------ */
/* SPL token balances                                                                     */
/* ------------------------------------------------------------------------------------ */

export interface TokenHolding {
  mint: string;
  amount: number;
  decimals: number;
  program: "spl-token" | "token-2022" | "native";
}

interface ParsedTokenAmount {
  info?: {
    mint?: string;
    tokenAmount?: { uiAmount: number | null; uiAmountString?: string; decimals: number };
  };
}

/**
 * Reads all SPL Token + Token-2022 balances for an owner via getParsedTokenAccountsByOwner,
 * aggregates by mint, drops empty accounts, and includes native SOL as wrapped SOL so it can
 * be priced alongside SPL tokens.
 */
export async function getWalletHoldings(connection: Connection, owner: PublicKey): Promise<TokenHolding[]> {
  const [legacy, t22, lamports] = await Promise.all([
    connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
    connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }).catch(() => ({ value: [] })),
    connection.getBalance(owner),
  ]);

  const byMint = new Map<string, TokenHolding>();
  const ingest = (accounts: typeof legacy.value, program: TokenHolding["program"]) => {
    for (const acc of accounts) {
      const data = acc.account.data;
      if (!("parsed" in data)) continue;
      const parsed = data.parsed as ParsedTokenAmount;
      const mint = parsed.info?.mint;
      const ta = parsed.info?.tokenAmount;
      if (!mint || !ta) continue;
      const amount = ta.uiAmount ?? Number(ta.uiAmountString ?? 0);
      if (!amount || amount <= 0) continue;
      const existing = byMint.get(mint);
      if (existing) existing.amount += amount;
      else byMint.set(mint, { mint, amount, decimals: ta.decimals, program });
    }
  };
  ingest(legacy.value, "spl-token");
  ingest(t22.value, "token-2022");

  if (lamports > 0) {
    const sol = lamports / LAMPORTS_PER_SOL;
    const existing = byMint.get(WRAPPED_SOL_MINT);
    if (existing) existing.amount += sol;
    else byMint.set(WRAPPED_SOL_MINT, { mint: WRAPPED_SOL_MINT, amount: sol, decimals: 9, program: "native" });
  }

  return Array.from(byMint.values());
}

/* ------------------------------------------------------------------------------------ */
/* Watchlist digest                                                                       */
/* ------------------------------------------------------------------------------------ */

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

import { canonicalWatchlistPayload } from "./watchlistCanonical";
export { canonicalWatchlistPayload };

export async function buildWatchlistDigest(mints: string[]): Promise<{ payload: string; hash: string; memo: string }> {
  const payload = canonicalWatchlistPayload(mints);
  const hash = await sha256Hex(payload);
  return { payload, hash, memo: `${WATCHLIST_MEMO_PREFIX}${hash}` };
}

/* ------------------------------------------------------------------------------------ */
/* Watchlist memo V1 (readable + restorable)                                              */
/* ------------------------------------------------------------------------------------ */

/**
 * `ALPHAPULSE_WL_V1:{"w":"<wallet>","t":<unix>,"c":[{"s":"TRUMP","m":"<mint>","l":"OFFICIAL TRUMP"}],"h":"<sha256>"}`
 *
 * w = wallet, t = commit time (unix seconds), c = coins (s = symbol, m = mint / id, l = label),
 * h = SHA-256 of the canonical mint list (same digest as the digest-only memo, so both stay verifiable).
 */
export const WATCHLIST_V1_PREFIX = "ALPHAPULSE_WL_V1:";
/** A legacy tx is capped at 1,232 bytes; ~900 bytes of memo leaves room for signature, keys and blockhash. */
export const MAX_MEMO_BYTES = 900;

export interface WatchlistCoin {
  symbol: string;
  mint: string;
  label: string;
  /** Not written to the memo (size); restored from the backend store when available. */
  imageUrl?: string | null;
}

export interface WatchlistMemoV1 {
  wallet: string;
  committedAt: number;
  coins: WatchlistCoin[];
  hash: string;
}

const clean = (v: string, max: number) =>
  v
    .replace(/[\u0000-\u001f\u007f"\\]/g, "")
    .trim()
    .slice(0, max);

export const memoByteLength = (memo: string) => new TextEncoder().encode(memo).length;

export async function buildWatchlistMemoV1(
  wallet: string,
  coins: WatchlistCoin[],
  committedAt: number,
): Promise<{ memo: string; bytes: number; hash: string; fits: boolean }> {
  const unique = Array.from(new Map(coins.map((c) => [c.mint, c])).values()).sort((a, b) => a.mint.localeCompare(b.mint));
  const hash = await sha256Hex(canonicalWatchlistPayload(unique.map((c) => c.mint)));
  const body = {
    w: wallet,
    t: Math.floor(committedAt),
    c: unique.map((c) => ({ s: clean(c.symbol, 16), m: clean(c.mint, 64), l: clean(c.label, 28) })),
    h: hash,
  };
  const memo = `${WATCHLIST_V1_PREFIX}${JSON.stringify(body)}`;
  const bytes = memoByteLength(memo);
  return { memo, bytes, hash, fits: bytes <= MAX_MEMO_BYTES };
}

/** Parse a raw memo (with or without the RPC's "[len] " prefix). Returns null for anything else. */
export function parseWatchlistMemo(raw: string): WatchlistMemoV1 | null {
  const text = raw.replace(/^\[\d+\]\s*/, "").trim();
  if (!text.startsWith(WATCHLIST_V1_PREFIX)) return null;
  try {
    const body = JSON.parse(text.slice(WATCHLIST_V1_PREFIX.length)) as { w?: unknown; t?: unknown; c?: unknown; h?: unknown };
    if (typeof body.w !== "string" || !Array.isArray(body.c)) return null;
    const coins = body.c
      .filter((c): c is { s: string; m: string; l?: string } => !!c && typeof c === "object" && typeof (c as { m?: unknown }).m === "string" && typeof (c as { s?: unknown }).s === "string")
      .map((c) => ({ symbol: clean(c.s, 16), mint: clean(c.m, 64), label: clean(typeof c.l === "string" ? c.l : c.s, 28) }))
      .filter((c) => c.mint.length > 0)
      .slice(0, 50);
    return { wallet: body.w, committedAt: typeof body.t === "number" ? body.t : 0, coins, hash: typeof body.h === "string" ? body.h : "" };
  } catch {
    return null;
  }
}

export interface RestoredWatchlist extends WatchlistMemoV1 {
  signature: string;
  blockTime: number | null;
  /** Exact memo text found on-chain. */
  rawMemo: string;
  /** "memo" = coins read from the V1 memo; "backend" = digest memo resolved via the hash store. */
  source: "memo" | "backend";
}

const DIGEST_RE = /^ALPHAPULSE_WATCHLIST:([a-f0-9]{64})$/;

/** Resolves a digest to its coin list (e.g. GET /api/watchlist/<hash>). Return null when unknown. */
export type DigestResolver = (hash: string) => Promise<WatchlistCoin[] | null>;

type Found = { kind: "v1"; memo: WatchlistMemoV1; raw: string } | { kind: "digest"; hash: string; raw: string };

function classifyMemo(raw: string, owner: string): Found | null {
  const text = raw.replace(/^\[\d+\]\s*/, "").trim();
  const v1 = parseWatchlistMemo(text);
  if (v1) return v1.wallet === owner ? { kind: "v1", memo: v1, raw: text } : null;
  const d = DIGEST_RE.exec(text);
  return d ? { kind: "digest", hash: d[1], raw: text } : null;
}

/**
 * Finds the newest successful AlphaPulse watchlist commit signed by `wallet`:
 *  - `ALPHAPULSE_WL_V1:{…}` → coins come straight from the memo (embedded wallet must match the signer).
 *  - `ALPHAPULSE_WATCHLIST:<sha256>` → coins are fetched via `resolveDigest` and re-hashed locally.
 * Uses the `memo` field of getSignaturesForAddress, falling back to parsed transactions.
 */
export async function findLatestWatchlistMemo(
  connection: Connection,
  wallet: PublicKey,
  opts: { limit?: number; resolveDigest?: DigestResolver } = {},
): Promise<RestoredWatchlist | null> {
  const owner = wallet.toBase58();
  const sigs = await connection.getSignaturesForAddress(wallet, { limit: opts.limit ?? 100 }, "confirmed");
  const ok = sigs.filter((s) => !s.err);

  const candidates: Array<{ found: Found; signature: string; blockTime: number | null }> = [];
  for (const s of ok) {
    if (!s.memo) continue;
    for (const part of s.memo.split(/;\s*(?=\[\d+\])/)) {
      const found = classifyMemo(part, owner);
      if (found) candidates.push({ found, signature: s.signature, blockTime: s.blockTime ?? null });
    }
  }
  if (candidates.length === 0 && !ok.some((s) => s.memo)) {
    // Fallback for RPCs that don't populate `memo`.
    const recent = ok.slice(0, 15);
    const txs = await connection.getParsedTransactions(recent.map((s) => s.signature), { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    txs.forEach((tx, i) => {
      for (const ix of tx?.transaction.message.instructions ?? []) {
        if (!ix.programId.equals(MEMO_PROGRAM_ID) || !("parsed" in ix) || typeof ix.parsed !== "string") continue;
        const found = classifyMemo(ix.parsed, owner);
        if (found) candidates.push({ found, signature: recent[i].signature, blockTime: recent[i].blockTime ?? null });
      }
    });
  }

  // Newest first (signatures are returned newest → oldest).
  for (const c of candidates) {
    const base = { signature: c.signature, blockTime: c.blockTime, rawMemo: c.found.raw };
    if (c.found.kind === "v1") {
      let coins = c.found.memo.coins;
      // Optional enrichment (logos) from the store; never required.
      if (opts.resolveDigest && c.found.memo.hash) {
        const extra = await opts.resolveDigest(c.found.memo.hash).catch(() => null);
        if (extra) coins = coins.map((coin) => ({ ...coin, imageUrl: extra.find((e) => e.mint === coin.mint)?.imageUrl ?? null }));
      }
      return { ...c.found.memo, coins, ...base, source: "memo" };
    }
    if (!opts.resolveDigest) continue;
    const coins = await opts.resolveDigest(c.found.hash).catch(() => null);
    if (!coins?.length) continue; // digest exists on-chain but its list was never stored — try older commits
    const check = await sha256Hex(canonicalWatchlistPayload(coins.map((x) => x.mint)));
    if (check !== c.found.hash) continue; // never trust a list that doesn't hash to the on-chain digest
    return { wallet: owner, committedAt: c.blockTime ?? 0, coins, hash: c.found.hash, ...base, source: "backend" };
  }
  return null;
}

/** Store a watchlist behind its digest so digest-only commits can be restored later. */
export async function storeWatchlistBackup(hash: string, wallet: string, coins: WatchlistCoin[]): Promise<boolean> {
  try {
    const res = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hash, wallet, coins }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Browser resolver for findLatestWatchlistMemo. */
export const resolveDigestFromBackend: DigestResolver = async (hash) => {
  const res = await fetch(`/api/watchlist/${hash}`);
  if (!res.ok) return null;
  const body = (await res.json()) as { coins?: Array<{ symbol: string; mint: string; label: string; imageUrl?: string | null }> };
  return Array.isArray(body.coins) ? body.coins.map((c) => ({ symbol: c.symbol, mint: c.mint, label: c.label || c.symbol, imageUrl: c.imageUrl ?? null })) : null;
};

/* ------------------------------------------------------------------------------------ */
/* Memo transaction                                                                       */
/* ------------------------------------------------------------------------------------ */

export function createMemoInstruction(memo: string, signer: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    data: Buffer.from(memo, "utf8"),
  });
}

/**
 * The Memo program validates and logs every byte, so long memos exceed the default
 * 200k compute units. Request a budget sized to the memo (no priority fee → same base fee).
 */
export function memoComputeUnits(memo: string): number {
  return Math.min(1_400_000, 80_000 + memoByteLength(memo) * 1_200);
}

export async function buildMemoTransaction(connection: Connection, payer: PublicKey, memo: string) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const transaction = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight });
  if (memoByteLength(memo) > 120) transaction.add(ComputeBudgetProgram.setComputeUnitLimit({ units: memoComputeUnits(memo) }));
  transaction.add(createMemoInstruction(memo, payer));
  return { transaction, blockhash, lastValidBlockHeight };
}

export interface MemoSigner {
  publicKey: PublicKey;
  signTransaction?: (tx: Transaction) => Promise<Transaction>;
  sendTransaction: (tx: Transaction, connection: Connection) => Promise<string>;
}

/**
 * Signs the memo transaction with the wallet and broadcasts it through the Devnet
 * connection ourselves, so the proof always lands on Devnet regardless of which
 * network the wallet UI is set to.
 */
export async function sendMemoTransaction(connection: Connection, signer: MemoSigner, memo: string): Promise<string> {
  const { transaction, blockhash, lastValidBlockHeight } = await buildMemoTransaction(connection, signer.publicKey, memo);

  let signature: string;
  if (signer.signTransaction) {
    const signed = await signer.signTransaction(transaction);
    signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
  } else {
    signature = await signer.sendTransaction(transaction, connection);
  }

  const confirmation = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  if (confirmation.value.err) {
    throw new Error(`Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
  }
  return signature;
}

export async function requestDevnetAirdrop(connection: Connection, owner: PublicKey, sol = 1): Promise<string> {
  const signature = await connection.requestAirdrop(owner, sol * LAMPORTS_PER_SOL);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  return signature;
}

export function solscanTxUrl(signature: string, network: SolanaNetwork = "devnet"): string {
  return `https://solscan.io/tx/${signature}${network === "devnet" ? "?cluster=devnet" : ""}`;
}

export function solscanAccountUrl(address: string, network: SolanaNetwork = "mainnet-beta"): string {
  return `https://solscan.io/account/${address}${network === "devnet" ? "?cluster=devnet" : ""}`;
}

export function solscanTokenUrl(mint: string): string {
  return `https://solscan.io/token/${mint}`;
}
