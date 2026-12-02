/**
 * Canonical watchlist encoding shared by the browser (memo digest) and the server
 * (backend store verification). Sorted + de-duplicated mints → stable SHA-256.
 */
export function canonicalWatchlistPayload(mints: string[]): string {
  const sorted = Array.from(new Set(mints.map((m) => m.trim()).filter(Boolean))).sort();
  return JSON.stringify({ app: "alphapulse", v: 1, mints: sorted });
}

export const HASH_RE = /^[a-f0-9]{64}$/;
export const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface StoredCoin {
  symbol: string;
  mint: string;
  label: string;
  imageUrl?: string | null;
}

export interface StoredWatchlist {
  hash: string;
  wallet: string | null;
  coins: StoredCoin[];
  createdAt: number;
}
