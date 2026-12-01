/**
 * Solana helpers: SPL balance reader, Web Crypto SHA-256 watchlist hasher, and the
 * Devnet Memo transaction builder used for on-chain watchlist proofs.
 */

import {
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

/** Canonical JSON payload: sorted, de-duplicated mints so the same set always hashes the same. */
export function canonicalWatchlistPayload(mints: string[]): string {
  const sorted = Array.from(new Set(mints.map((m) => m.trim()).filter(Boolean))).sort();
  return JSON.stringify({ app: "alphapulse", v: 1, mints: sorted });
}

export async function buildWatchlistDigest(mints: string[]): Promise<{ payload: string; hash: string; memo: string }> {
  const payload = canonicalWatchlistPayload(mints);
  const hash = await sha256Hex(payload);
  return { payload, hash, memo: `${WATCHLIST_MEMO_PREFIX}${hash}` };
}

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

export async function buildMemoTransaction(connection: Connection, payer: PublicKey, memo: string) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const transaction = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight }).add(
    createMemoInstruction(memo, payer),
  );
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
