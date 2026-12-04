import { NextResponse, type NextRequest } from "next/server";
import snapshot from "@/lib/fallbackSnapshot.json";

/**
 * Secure server-side CoinGecko proxy.
 *
 *   /api/coingecko/<path>?<query>  →  https://{api|pro-api}.coingecko.com/api/v3/<path>?<query>
 *
 * - The API key never leaves the server.
 * - Only allow-listed path prefixes are forwarded (no open proxy).
 * - Upstream responses are cached by Next's data cache for 30s.
 * - On 429 / 5xx / network failure, it serves the last good response from memory (STALE),
 *   then a bundled snapshot (FALLBACK), so the UI never crashes during a live demo.
 */

const ALLOWED_PREFIXES = ["simple/", "coins/", "onchain/"];
const SEGMENT_PATTERN = /^[A-Za-z0-9_.,-]+$/;
const REVALIDATE_SECONDS = 30;
const MEMORY_CACHE_LIMIT = 200;

type CacheEntry = { body: string; storedAt: number };
const lastGood = new Map<string, CacheEntry>();

function remember(key: string, body: string) {
  if (lastGood.size >= MEMORY_CACHE_LIMIT) {
    const oldest = lastGood.keys().next().value;
    if (oldest !== undefined) lastGood.delete(oldest);
  }
  lastGood.delete(key);
  lastGood.set(key, { body, storedAt: Date.now() });
}

function upstreamConfig() {
  const apiKey = process.env.COINGECKO_API_KEY;
  const tier = process.env.COINGECKO_API_TIER === "pro" ? "pro" : "demo";
  return tier === "pro"
    ? { apiKey, base: "https://pro-api.coingecko.com/api/v3", header: "x-cg-pro-api-key" }
    : { apiKey, base: "https://api.coingecko.com/api/v3", header: "x-cg-demo-api-key" };
}

/** Bundled snapshot of real CoinGecko data for the endpoints the UI depends on. */
function snapshotFor(path: string): unknown | null {
  if (path === "simple/price") return snapshot.simplePrice;
  if (path === "onchain/networks/solana/trending_pools") return snapshot.trendingPools;
  if (path === "onchain/networks/solana/new_pools") return snapshot.newPools;
  if (path === "coins/markets") return snapshot.markets;
  return null;
}

function json(body: string | unknown, status: number, cache: "LIVE" | "STALE" | "FALLBACK" | "NONE", extra: Record<string, string> = {}) {
  return new NextResponse(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cache === "LIVE" ? `public, s-maxage=${REVALIDATE_SECONDS}, stale-while-revalidate=60` : "no-store",
      "x-alphapulse-cache": cache,
      // Plan tier only (never the key), so the client can fetch more pages on Pro.
      "x-alphapulse-tier": process.env.COINGECKO_API_TIER === "pro" ? "pro" : "demo",
      ...extra,
    },
  });
}

function degrade(cacheKey: string, path: string, status: number, reason: string) {
  const cached = lastGood.get(cacheKey);
  if (cached) {
    return json(cached.body, 200, "STALE", {
      "x-alphapulse-reason": reason,
      "x-alphapulse-age": String(Math.round((Date.now() - cached.storedAt) / 1000)),
    });
  }
  const fallback = snapshotFor(path);
  if (fallback) {
    return json(fallback, 200, "FALLBACK", { "x-alphapulse-reason": reason, "x-alphapulse-snapshot": snapshot.capturedAt });
  }
  const retryAfter = status === 429 ? { "retry-after": "30" } : undefined;
  return json(
    { error: status === 429 ? "CoinGecko rate limit reached. Please retry in a few seconds." : `CoinGecko unavailable: ${reason}` },
    status === 429 ? 429 : 502,
    "NONE",
    retryAfter,
  );
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;

  if (!segments?.length || !segments.every((s) => SEGMENT_PATTERN.test(s) && s !== "." && s !== "..")) {
    return json({ error: "Invalid path" }, 400, "NONE");
  }
  const path = segments.join("/");
  if (!ALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix) || `${path}/` === prefix)) {
    return json({ error: "Endpoint not allowed" }, 403, "NONE");
  }

  const search = request.nextUrl.search;
  const cacheKey = `${path}${search}`;
  const { apiKey, base, header } = upstreamConfig();

  if (!apiKey) return degrade(cacheKey, path, 500, "missing COINGECKO_API_KEY");

  try {
    const upstream = await fetch(`${base}/${path}${search}`, {
      headers: { accept: "application/json", [header]: apiKey },
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(10_000),
    });

    if (upstream.status === 429 || upstream.status >= 500) {
      return degrade(cacheKey, path, upstream.status, `upstream ${upstream.status}`);
    }

    const body = await upstream.text();
    if (!upstream.ok) {
      // Client errors (bad params, unknown token) are passed through without fallback.
      return json(body || JSON.stringify({ error: `Upstream ${upstream.status}` }), upstream.status, "NONE");
    }

    remember(cacheKey, body);
    return json(body, 200, "LIVE");
  } catch (err) {
    const reason = err instanceof Error ? err.message : "network error";
    return degrade(cacheKey, path, 503, reason);
  }
}
