/** Live Jupiter quotes for buying a token with USDC, used to check the AMM price-impact estimate. */

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const QUOTE_SIZES_USD = [1_000, 10_000] as const;

export interface LiveQuote {
  sizeUsd: number;
  /** Price impact of the best route, in percent (Jupiter reports a fraction). */
  impactPct: number;
  /** Raw output amount in the token's base units. */
  outAmount: string;
  /** DEX labels used by the route, in order (e.g. "Meteora DLMM", "Raydium CLMM"). */
  route: string[];
}

export interface LiveQuotes {
  mint: string;
  quotes: LiveQuote[];
  fetchedAt: number;
}

export async function getLiveQuotes(mint: string, signal?: AbortSignal): Promise<LiveQuotes> {
  const res = await fetch(`/api/jupiter/quote?mint=${encodeURIComponent(mint)}`, { signal });
  const body = (await res.json()) as LiveQuotes & { error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? `Quote failed (${res.status})`);
  return body;
}
