import { NextResponse, type NextRequest } from "next/server";
import { QUOTE_SIZES_USD, USDC_MINT, type LiveQuote, type LiveQuotes } from "@/lib/jupiter";
import { BASE58_RE } from "@/lib/watchlistCanonical";

/**
 * GET /api/jupiter/quote?mint=<mint> → best-route price impact for $1K and $10K USDC buys,
 * from Jupiter's quote API (all Solana DEXes). Cached in memory for 30 seconds per mint.
 *
 * JUPITER_QUOTE_URL overrides the endpoint; JUPITER_API_KEY is sent as x-api-key when set.
 */

const QUOTE_URL = process.env.JUPITER_QUOTE_URL || "https://lite-api.jup.ag/swap/v1/quote";
const CACHE_TTL_MS = 30_000;
const CACHE_LIMIT = 500;

const cache = new Map<string, { value: LiveQuotes; expires: number }>();

interface JupiterQuote {
  outAmount?: string;
  priceImpactPct?: string;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
  error?: string;
  errorCode?: string;
}

class QuoteError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function quote(mint: string, sizeUsd: number): Promise<LiveQuote> {
  const url = new URL(QUOTE_URL);
  url.searchParams.set("inputMint", USDC_MINT);
  url.searchParams.set("outputMint", mint);
  url.searchParams.set("amount", String(sizeUsd * 1_000_000)); // USDC has 6 decimals
  url.searchParams.set("slippageBps", "50");
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.JUPITER_API_KEY) headers["x-api-key"] = process.env.JUPITER_API_KEY;

  const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const body = (await res.json().catch(() => ({}))) as JupiterQuote;
  if (!res.ok || body.error) {
    if (body.errorCode === "COULD_NOT_FIND_ANY_ROUTE" || body.errorCode === "TOKEN_NOT_TRADABLE") {
      throw new QuoteError("No Jupiter route for this token", 404);
    }
    throw new QuoteError(body.error ?? `Jupiter error ${res.status}`, res.status === 429 ? 429 : 502);
  }
  const fraction = Number(body.priceImpactPct);
  if (!body.outAmount || !Number.isFinite(fraction)) throw new QuoteError("Unexpected Jupiter response", 502);
  const route = Array.from(new Set((body.routePlan ?? []).map((r) => r.swapInfo?.label).filter((l): l is string => !!l)));
  return { sizeUsd, impactPct: Math.abs(fraction) * 100, outAmount: body.outAmount, route };
}

export async function GET(request: NextRequest) {
  const mint = request.nextUrl.searchParams.get("mint") ?? "";
  if (!BASE58_RE.test(mint)) return NextResponse.json({ error: "Invalid mint address" }, { status: 400 });
  if (mint === USDC_MINT) return NextResponse.json({ error: "USDC can't be quoted against itself" }, { status: 422 });

  const hit = cache.get(mint);
  if (hit && hit.expires > Date.now()) return NextResponse.json(hit.value, { headers: { "x-cache": "HIT" } });

  try {
    const quotes = await Promise.all(QUOTE_SIZES_USD.map((size) => quote(mint, size)));
    const value: LiveQuotes = { mint, quotes, fetchedAt: Date.now() };
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
    cache.set(mint, { value, expires: Date.now() + CACHE_TTL_MS });
    return NextResponse.json(value, { headers: { "x-cache": "MISS" } });
  } catch (err) {
    const status = err instanceof QuoteError ? err.status : 502;
    return NextResponse.json({ error: err instanceof Error ? err.message : "Quote failed" }, { status });
  }
}
