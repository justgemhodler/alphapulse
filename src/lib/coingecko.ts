/**
 * Typed CoinGecko REST + On-Chain (GeckoTerminal) API client.
 *
 * All browser requests go through the internal proxy at /api/coingecko/* so the API key
 * stays on the server. Normalizers convert JSON:API payloads into flat, UI-ready objects.
 */

import { calculatePoolRiskScore, type RiskResult } from "./riskEngine";
import { extractCoinLinks, extractTokenLinks, type SocialKind, type SocialLink } from "./socials";
import { toNumber } from "./utils";

export type { SocialKind, SocialLink };

/* ------------------------------------------------------------------------------------ */
/* Transport                                                                              */
/* ------------------------------------------------------------------------------------ */

/** How the proxy served the response (x-alphapulse-cache header). */
export type CacheStatus = "LIVE" | "STALE" | "FALLBACK";

export interface ApiResult<T> {
  data: T;
  cache: CacheStatus;
  /** CoinGecko plan the server proxy is using. */
  tier: "demo" | "pro";
}

export class CoinGeckoError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "CoinGeckoError";
  }
}

export async function cgFetch<T>(path: string, signal?: AbortSignal): Promise<ApiResult<T>> {
  const res = await fetch(`/api/coingecko/${path.replace(/^\//, "")}`, { signal });
  if (!res.ok) {
    let message = `CoinGecko request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* ignore non-JSON error bodies */
    }
    throw new CoinGeckoError(message, res.status);
  }
  const header = res.headers.get("x-alphapulse-cache");
  const cache: CacheStatus = header === "STALE" || header === "FALLBACK" ? header : "LIVE";
  const tier = res.headers.get("x-alphapulse-tier") === "pro" ? "pro" : "demo";
  return { data: (await res.json()) as T, cache, tier };
}

/* ------------------------------------------------------------------------------------ */
/* Raw API types                                                                          */
/* ------------------------------------------------------------------------------------ */

export type SimplePriceResponse = Record<string, { usd?: number; usd_24h_change?: number }>;

type TimeframeMap<T> = Partial<Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", T>>;

export interface RawPool {
  id: string;
  type: "pool";
  attributes: {
    address: string;
    name: string;
    base_token_price_usd: string | null;
    quote_token_price_usd: string | null;
    pool_created_at: string | null;
    fdv_usd: string | null;
    market_cap_usd: string | null;
    reserve_in_usd: string | null;
    price_change_percentage: TimeframeMap<string | null>;
    volume_usd: TimeframeMap<string | null>;
    transactions: TimeframeMap<{ buys: number; sells: number; buyers?: number; sellers?: number }>;
  };
  relationships?: {
    base_token?: { data: { id: string; type: string } | null };
    quote_token?: { data: { id: string; type: string } | null };
    dex?: { data: { id: string; type: string } | null };
  };
}

export interface RawToken {
  id: string;
  type: "token";
  relationships?: { top_pools?: { data?: Array<{ id: string }> | null } };
  attributes: {
    address: string;
    name: string;
    symbol: string;
    decimals?: number;
    image_url?: string | null;
    coingecko_coin_id?: string | null;
    price_usd?: string | null;
    fdv_usd?: string | null;
    market_cap_usd?: string | null;
    total_reserve_in_usd?: string | null;
    volume_usd?: { h24?: string | null };
  };
}

interface RawDex {
  id: string;
  type: "dex";
  attributes?: { name?: string };
}

export interface PoolsResponse {
  data: RawPool[];
  included?: Array<RawToken | RawDex | RawPool>;
}

export interface TokensMultiResponse {
  data: RawToken[];
  included?: RawPool[];
}

export interface CoinDetailResponse {
  id: string;
  symbol: string;
  name: string;
  categories?: Array<string | null>;
  platforms?: Record<string, string | null>;
  description?: { en?: string };
  links?: {
    homepage?: Array<string | null>;
    whitepaper?: string | null;
    official_forum_url?: Array<string | null>;
    chat_url?: Array<string | null>;
    announcement_url?: Array<string | null>;
    twitter_screen_name?: string | null;
    facebook_username?: string | null;
    telegram_channel_identifier?: string | null;
    subreddit_url?: string | null;
    repos_url?: { github?: Array<string | null> };
  };
  image?: { large?: string; small?: string };
  genesis_date?: string | null;
  market_cap_rank?: number | null;
  market_data?: {
    current_price?: { usd?: number };
    ath?: { usd?: number };
    ath_change_percentage?: { usd?: number };
    ath_date?: { usd?: string };
    atl?: { usd?: number };
    market_cap?: { usd?: number };
    fully_diluted_valuation?: { usd?: number };
    total_volume?: { usd?: number };
    high_24h?: { usd?: number };
    low_24h?: { usd?: number };
    price_change_percentage_24h?: number | null;
    price_change_percentage_7d?: number | null;
    price_change_percentage_30d?: number | null;
    price_change_percentage_1y?: number | null;
    circulating_supply?: number | null;
    total_supply?: number | null;
    max_supply?: number | null;
  };
}

export interface MarketChartResponse {
  prices: Array<[number, number]>;
  total_volumes?: Array<[number, number]>;
}

export interface MarketCoin {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number | null;
  market_cap: number | null;
  market_cap_rank: number | null;
  total_volume: number | null;
  high_24h: number | null;
  low_24h: number | null;
  price_change_percentage_24h: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  sparkline_in_7d?: { price: number[] } | null;
}

/* ------------------------------------------------------------------------------------ */
/* Normalized types                                                                       */
/* ------------------------------------------------------------------------------------ */

export type PoolSource = "trending" | "new";

export interface SolanaPool {
  id: string;
  address: string;
  name: string;
  dexId: string;
  dexLabel: string;
  baseToken: { address: string; symbol: string; name: string; imageUrl: string | null };
  quoteSymbol: string;
  priceUsd: number | null;
  change5m: number | null;
  change1h: number | null;
  change24h: number | null;
  volume24h: number | null;
  liquidityUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  createdAt: string | null;
  buys24h: number | null;
  sells24h: number | null;
  sources: PoolSource[];
  risk: RiskResult;
}

export interface CoinDetail {
  id: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  rank: number | null;
  categories: string[];
  description: string;
  homepage: string | null;
  whitepaper: string | null;
  twitter: string | null;
  socials: SocialLink[];
  solanaMint: string | null;
  chainCount: number;
  priceUsd: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  change1y: number | null;
  high24h: number | null;
  low24h: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  volume24hUsd: number | null;
  athUsd: number | null;
  athChangePct: number | null;
  athDate: string | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
}

export interface PricePoint {
  t: number;
  price: number;
}

export interface TokenMarketData {
  address: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24h: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  /** Deepest pool for this token (links to /token/<pool>). */
  topPoolAddress: string | null;
}

/* ------------------------------------------------------------------------------------ */
/* Normalizers                                                                            */
/* ------------------------------------------------------------------------------------ */

const DEX_LABELS: Record<string, string> = {
  raydium: "RAYDIUM",
  "raydium-clmm": "RAYDIUM CLMM",
  "raydium-cp": "RAYDIUM CP",
  "raydium-launchlab": "LAUNCHLAB",
  orca: "ORCA",
  meteora: "METEORA",
  "meteora-damm-v2": "METEORA DAMM",
  "meteora-dbc": "METEORA DBC",
  pumpswap: "PUMPSWAP",
  "pump-fun": "PUMP.FUN",
  lifinity: "LIFINITY",
  phoenix: "PHOENIX",
  fluxbeam: "FLUXBEAM",
};

export function dexLabel(dexId: string): string {
  return DEX_LABELS[dexId] ?? dexId.replace(/[-_]/g, " ").toUpperCase();
}

function stripNetwork(id: string): string {
  return id.replace(/^solana_/, "");
}

export function normalizePools(response: PoolsResponse, source: PoolSource): SolanaPool[] {
  const tokens = new Map<string, RawToken>();
  const dexes = new Map<string, RawDex>();
  for (const inc of response.included ?? []) {
    if (inc.type === "token") tokens.set(inc.id, inc);
    else if (inc.type === "dex") dexes.set(inc.id, inc);
  }

  return (response.data ?? []).map((pool) => {
    const a = pool.attributes;
    const baseId = pool.relationships?.base_token?.data?.id ?? "";
    const quoteId = pool.relationships?.quote_token?.data?.id ?? "";
    const dexId = pool.relationships?.dex?.data?.id ?? "unknown";
    const base = tokens.get(baseId);
    const quote = tokens.get(quoteId);
    const [nameBase = "?", nameQuote = "?"] = a.name.split(" / ");

    const tx = a.transactions?.h24;
    const normalized: Omit<SolanaPool, "risk"> = {
      id: pool.id,
      address: a.address,
      name: a.name,
      dexId,
      dexLabel: DEX_LABELS[dexId] ?? dexes.get(dexId)?.attributes?.name?.toUpperCase() ?? dexLabel(dexId),
      baseToken: {
        address: base?.attributes.address ?? stripNetwork(baseId),
        symbol: base?.attributes.symbol ?? nameBase,
        name: base?.attributes.name ?? nameBase,
        imageUrl: base?.attributes.image_url && base.attributes.image_url !== "missing.png" ? base.attributes.image_url : null,
      },
      quoteSymbol: quote?.attributes.symbol ?? nameQuote.replace(/\s.*$/, ""),
      priceUsd: toNumber(a.base_token_price_usd),
      change5m: toNumber(a.price_change_percentage?.m5),
      change1h: toNumber(a.price_change_percentage?.h1),
      change24h: toNumber(a.price_change_percentage?.h24),
      volume24h: toNumber(a.volume_usd?.h24),
      liquidityUsd: toNumber(a.reserve_in_usd),
      fdvUsd: toNumber(a.fdv_usd),
      marketCapUsd: toNumber(a.market_cap_usd),
      createdAt: a.pool_created_at,
      buys24h: tx?.buys ?? null,
      sells24h: tx?.sells ?? null,
      sources: [source],
    };

    return {
      ...normalized,
      risk: calculatePoolRiskScore({
        liquidityUsd: normalized.liquidityUsd,
        volume24hUsd: normalized.volume24h,
        change1h: normalized.change1h,
        change24h: normalized.change24h,
        createdAt: normalized.createdAt,
        buys24h: normalized.buys24h,
        sells24h: normalized.sells24h,
      }),
    };
  });
}

/** Merge pool lists, de-duplicating by pool id and combining their sources. */
export function mergePools(...lists: SolanaPool[][]): SolanaPool[] {
  const byId = new Map<string, SolanaPool>();
  for (const list of lists) {
    for (const pool of list) {
      const existing = byId.get(pool.id);
      if (existing) {
        existing.sources = Array.from(new Set([...existing.sources, ...pool.sources]));
      } else {
        byId.set(pool.id, { ...pool, sources: [...pool.sources] });
      }
    }
  }
  return Array.from(byId.values());
}

export function normalizeTokens(response: TokensMultiResponse): TokenMarketData[] {
  return (response.data ?? []).map((t) => ({
    address: t.attributes.address,
    symbol: t.attributes.symbol,
    name: t.attributes.name,
    imageUrl: t.attributes.image_url && t.attributes.image_url !== "missing.png" ? t.attributes.image_url : null,
    priceUsd: toNumber(t.attributes.price_usd),
    liquidityUsd: toNumber(t.attributes.total_reserve_in_usd),
    volume24h: toNumber(t.attributes.volume_usd?.h24),
    marketCapUsd: toNumber(t.attributes.market_cap_usd),
    fdvUsd: toNumber(t.attributes.fdv_usd),
    topPoolAddress: t.relationships?.top_pools?.data?.[0]?.id?.replace(/^solana_/, "") ?? null,
  }));
}

/** Strip CoinGecko's HTML (anchors, line breaks) down to plain paragraphs. */
function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Ecosystem tags ("Solana Ecosystem", …) are noise in the detail view; keep asset-type categories. */
function assetCategories(categories: Array<string | null> | undefined): string[] {
  return (categories ?? []).filter((c): c is string => !!c && !/ecosystem|portfolio|holdings/i.test(c));
}

export function normalizeCoinDetail(d: CoinDetailResponse): CoinDetail {
  const md = d.market_data ?? {};
  const platforms = d.platforms ?? {};
  const { homepage, whitepaper, socials } = extractCoinLinks(d.links);
  return {
    id: d.id,
    symbol: d.symbol,
    name: d.name,
    imageUrl: d.image?.large ?? d.image?.small ?? null,
    rank: d.market_cap_rank ?? null,
    categories: assetCategories(d.categories),
    description: plainText(d.description?.en ?? ""),
    homepage,
    whitepaper,
    twitter: d.links?.twitter_screen_name || null,
    socials,
    solanaMint: platforms.solana || null,
    chainCount: Object.entries(platforms).filter(([chain, addr]) => chain && addr).length,
    priceUsd: md.current_price?.usd ?? null,
    change24h: md.price_change_percentage_24h ?? null,
    change7d: md.price_change_percentage_7d ?? null,
    change30d: md.price_change_percentage_30d ?? null,
    change1y: md.price_change_percentage_1y ?? null,
    high24h: md.high_24h?.usd ?? null,
    low24h: md.low_24h?.usd ?? null,
    marketCapUsd: md.market_cap?.usd ?? null,
    fdvUsd: md.fully_diluted_valuation?.usd ?? null,
    volume24hUsd: md.total_volume?.usd ?? null,
    athUsd: md.ath?.usd ?? null,
    athChangePct: md.ath_change_percentage?.usd ?? null,
    athDate: md.ath_date?.usd ?? null,
    circulatingSupply: md.circulating_supply ?? null,
    totalSupply: md.total_supply ?? null,
    maxSupply: md.max_supply ?? null,
  };
}

/* ------------------------------------------------------------------------------------ */
/* Endpoint helpers                                                                       */
/* ------------------------------------------------------------------------------------ */

export const ENDPOINTS = {
  simplePrice: "simple/price?vs_currencies=usd&ids=bitcoin,solana&include_24hr_change=true",
  trendingPools: (page = 1) => `onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&page=${page}`,
  newPools: (page = 1) => `onchain/networks/solana/new_pools?include=base_token,quote_token,dex&page=${page}`,
  coinDetail: (id: string) =>
    `coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`,
  pool: (address: string) => `onchain/networks/solana/pools/${address}?include=base_token,quote_token,dex`,
  tokenInfo: (mint: string) => `onchain/networks/solana/tokens/${mint}/info`,
  poolOhlcv: (pool: string, timeframe: "minute" | "hour" | "day", aggregate: number, limit: number) =>
    `onchain/networks/solana/pools/${pool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&currency=usd`,
  marketChart: (id: string, days: number) => `coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}`,
  tokensMulti: (addresses: string[]) => `onchain/networks/solana/tokens/multi/${addresses.join(",")}`,
  rwaMarkets:
    "coins/markets?vs_currency=usd&category=real-world-assets-rwa&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=24h,7d",
  topMarkets:
    "coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=24h,7d",
} as const;

export async function getSimplePrices(signal?: AbortSignal) {
  return cgFetch<SimplePriceResponse>(ENDPOINTS.simplePrice, signal);
}

/**
 * API pages (20 pools each) fetched per list. Demo keys: 3 trending + 3 new = up to 120 pools.
 * Pro keys (Analyst plan and up): all 10 pages GeckoTerminal serves per list = up to 400 pools.
 */
export const POOL_API_PAGES = 3;
export const POOL_API_PAGES_PRO = 10;

function poolRequests(from: number, to: number, signal?: AbortSignal) {
  const pages = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return [
    ...pages.map((page) => ({ source: "trending" as const, promise: cgFetch<PoolsResponse>(ENDPOINTS.trendingPools(page), signal) })),
    ...pages.map((page) => ({ source: "new" as const, promise: cgFetch<PoolsResponse>(ENDPOINTS.newPools(page), signal) })),
  ];
}

export async function getSolanaPools(signal?: AbortSignal): Promise<{ pools: SolanaPool[]; cache: CacheStatus }> {
  const requests: Array<{ source: PoolSource; promise: Promise<ApiResult<PoolsResponse>> }> = poolRequests(1, POOL_API_PAGES, signal);
  let settled = await Promise.allSettled(requests.map((r) => r.promise));

  // On a Pro key, fetch the remaining pages of both lists too.
  const isPro = settled.some((r) => r.status === "fulfilled" && r.value.tier === "pro" && r.value.cache === "LIVE");
  if (isPro) {
    const more = poolRequests(POOL_API_PAGES + 1, POOL_API_PAGES_PRO, signal);
    requests.push(...more);
    settled = settled.concat(await Promise.allSettled(more.map((r) => r.promise)));
  }

  const lists: SolanaPool[][] = [];
  const statuses: CacheStatus[] = [];
  settled.forEach((result, i) => {
    if (result.status !== "fulfilled") return;
    lists.push(normalizePools(result.value.data, requests[i].source));
    statuses.push(result.value.cache);
  });
  if (lists.length === 0) {
    const firstError = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
    throw firstError?.reason ?? new Error("Failed to load Solana pools");
  }

  const cache: CacheStatus = statuses.includes("FALLBACK") ? "FALLBACK" : statuses.includes("STALE") ? "STALE" : "LIVE";
  const pools = mergePools(...lists);
  pools.forEach((p) => poolHandoff.set(p.address, p));
  return { pools, cache };
}

/** The demo tier accepts up to 30 addresses per tokens/multi call. */
export const TOKENS_MULTI_CHUNK = 30;

export async function getTokensMulti(addresses: string[], signal?: AbortSignal): Promise<{ tokens: TokenMarketData[]; failedChunks: number }> {
  const tokens: TokenMarketData[] = [];
  let failedChunks = 0;
  for (let i = 0; i < addresses.length; i += TOKENS_MULTI_CHUNK) {
    const chunk = addresses.slice(i, i + TOKENS_MULTI_CHUNK);
    try {
      const res = await cgFetch<TokensMultiResponse>(ENDPOINTS.tokensMulti(chunk), signal);
      tokens.push(...normalizeTokens(res.data));
    } catch (err) {
      if (signal?.aborted) throw err;
      failedChunks += 1;
    }
  }
  return { tokens, failedChunks };
}

export async function getRwaMarkets(signal?: AbortSignal): Promise<{ coins: MarketCoin[]; cache: CacheStatus; usedFallback: boolean }> {
  try {
    const res = await cgFetch<MarketCoin[]>(ENDPOINTS.rwaMarkets, signal);
    if (Array.isArray(res.data) && res.data.length > 0) {
      res.data.forEach((c) => coinHandoff.set(c.id, c));
      return { coins: res.data, cache: res.cache, usedFallback: false };
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }
  const res = await cgFetch<MarketCoin[]>(ENDPOINTS.topMarkets, signal);
  res.data.forEach((c) => coinHandoff.set(c.id, c));
  return { coins: res.data, cache: res.cache, usedFallback: true };
}

export async function getCoinDetail(id: string, signal?: AbortSignal): Promise<{ detail: CoinDetail; cache: CacheStatus }> {
  const res = await cgFetch<CoinDetailResponse>(ENDPOINTS.coinDetail(id), signal);
  return { detail: normalizeCoinDetail(res.data), cache: res.cache };
}

export async function getMarketChart(id: string, days = 7, signal?: AbortSignal): Promise<PricePoint[]> {
  const res = await cgFetch<MarketChartResponse>(ENDPOINTS.marketChart(id, days), signal);
  return (res.data.prices ?? [])
    .filter(([t, p]) => Number.isFinite(t) && Number.isFinite(p))
    .map(([t, price]) => ({ t, price }));
}

/* ------------------------------------------------------------------------------------ */
/* Chart periods                                                                          */
/* ------------------------------------------------------------------------------------ */

export const POOL_PERIODS = {
  "1H": { timeframe: "minute", aggregate: 1, limit: 60, label: "1 hour" },
  "6H": { timeframe: "minute", aggregate: 5, limit: 72, label: "6 hours" },
  "24H": { timeframe: "minute", aggregate: 15, limit: 96, label: "24 hours" },
  "7D": { timeframe: "hour", aggregate: 1, limit: 168, label: "7 days" },
  "30D": { timeframe: "hour", aggregate: 4, limit: 180, label: "30 days" },
} as const;
export type PoolPeriod = keyof typeof POOL_PERIODS;
export const POOL_PERIOD_KEYS = Object.keys(POOL_PERIODS) as PoolPeriod[];

export const ASSET_PERIODS = {
  "24H": { days: 1, label: "24 hours" },
  "7D": { days: 7, label: "7 days" },
  "30D": { days: 30, label: "30 days" },
  "90D": { days: 90, label: "90 days" },
  "1Y": { days: 365, label: "1 year" },
} as const;
export type AssetPeriod = keyof typeof ASSET_PERIODS;
export const ASSET_PERIOD_KEYS = Object.keys(ASSET_PERIODS) as AssetPeriod[];

interface OhlcvResponse {
  data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
}

/** GeckoTerminal OHLCV for a Solana pool → close-price series, oldest first. */
export async function getPoolOhlcv(pool: string, period: PoolPeriod, signal?: AbortSignal): Promise<PricePoint[]> {
  const cfg = POOL_PERIODS[period];
  const res = await cgFetch<OhlcvResponse>(ENDPOINTS.poolOhlcv(pool, cfg.timeframe, cfg.aggregate, cfg.limit), signal);
  return (res.data.data?.attributes?.ohlcv_list ?? [])
    .map(([ts, , , , close]) => ({ t: ts * 1000, price: close }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.t - b.t);
}

/* ------------------------------------------------------------------------------------ */
/* Detail pages: handoff cache, single pool, token info                                   */
/* ------------------------------------------------------------------------------------ */

/**
 * List views stash what they already loaded so a detail page can render instantly
 * (then refresh in the background). Deep links still work: pages fetch on their own.
 */
const poolHandoff = new Map<string, SolanaPool>();
const coinHandoff = new Map<string, MarketCoin>();
export const peekPool = (address: string) => poolHandoff.get(address) ?? null;
export const peekMarketCoin = (id: string) => coinHandoff.get(id) ?? null;

interface SinglePoolResponse {
  data: RawPool;
  included?: Array<RawToken | RawDex | RawPool>;
}

export async function getPool(address: string, signal?: AbortSignal): Promise<SolanaPool> {
  const res = await cgFetch<SinglePoolResponse>(ENDPOINTS.pool(address), signal);
  const [pool] = normalizePools({ data: [res.data.data], included: res.data.included }, "trending");
  if (!pool) throw new CoinGeckoError("Pool not found", 404);
  pool.sources = peekPool(address)?.sources ?? [];
  poolHandoff.set(address, pool);
  return pool;
}

export interface TokenInfo {
  description: string;
  websites: string[];
  twitter: string | null;
  telegram: string | null;
  socials: SocialLink[];
  categories: string[];
  holdersCount: number | null;
  top10HoldersPct: number | null;
  mintAuthorityRenounced: boolean | null;
  freezeAuthorityRenounced: boolean | null;
  honeypot: "yes" | "no" | "unknown";
  gtScore: number | null;
  gtVerified: boolean;
}

interface TokenInfoResponse {
  data?: {
    attributes?: {
      description?: string | null;
      websites?: string[] | null;
      twitter_handle?: string | null;
      telegram_handle?: string | null;
      discord_url?: string | null;
      farcaster_url?: string | null;
      zora_url?: string | null;
      categories?: string[] | null;
      holders?: { count?: number | null; distribution_percentage?: { top_10?: string | null } | null } | null;
      mint_authority?: string | null;
      freeze_authority?: string | null;
      is_honeypot?: string | boolean | null;
      gt_score?: number | null;
      gt_verified?: boolean | null;
    };
  };
}

const renounced = (v: string | null | undefined): boolean | null => (v === undefined || v === null ? null : v === "no" || v === "" ? true : false);

export async function getTokenInfo(mint: string, signal?: AbortSignal): Promise<TokenInfo> {
  const res = await cgFetch<TokenInfoResponse>(ENDPOINTS.tokenInfo(mint), signal);
  const a = res.data.data?.attributes ?? {};
  const hp = a.is_honeypot;
  const { websites, socials } = extractTokenLinks({
    websites: a.websites,
    twitterHandle: a.twitter_handle,
    telegramHandle: a.telegram_handle,
    discordUrl: a.discord_url,
    farcasterUrl: a.farcaster_url,
    zoraUrl: a.zora_url,
  });
  return {
    description: (a.description ?? "").trim(),
    websites,
    twitter: a.twitter_handle || null,
    telegram: a.telegram_handle || null,
    socials,
    categories: (a.categories ?? []).filter(Boolean),
    holdersCount: a.holders?.count ?? null,
    top10HoldersPct: toNumber(a.holders?.distribution_percentage?.top_10),
    mintAuthorityRenounced: renounced(a.mint_authority),
    freezeAuthorityRenounced: renounced(a.freeze_authority),
    honeypot: hp === true || hp === "yes" ? "yes" : hp === false || hp === "no" ? "no" : "unknown",
    gtScore: a.gt_score ?? null,
    gtVerified: !!a.gt_verified,
  };
}
