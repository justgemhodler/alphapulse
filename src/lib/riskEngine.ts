/**
 * AlphaPulse Risk Engine
 *
 * Deterministic 0–100 liquidity & volatility risk score for Solana DEX pools and
 * long-tail SPL tokens. The same inputs always produce the same score, so results are
 * reproducible and explainable (no black-box model).
 *
 *   score = liquidity (0–35) + volatility (0–25) + turnover (0–15) + age (0–15) + flow (0–10)
 *
 * Tiers: 0–34 LOW · 35–64 MODERATE · 65–100 HIGH
 */

export type RiskTier = "LOW" | "MODERATE" | "HIGH";

export interface RiskInput {
  /** Pool reserve / total liquidity in USD. */
  liquidityUsd: number | null;
  /** 24h traded volume in USD. */
  volume24hUsd: number | null;
  /** 1h price change in percent. */
  change1h?: number | null;
  /** 24h price change in percent. */
  change24h?: number | null;
  /** ISO timestamp of pool creation. */
  createdAt?: string | null;
  /** 24h buy transaction count. */
  buys24h?: number | null;
  /** 24h sell transaction count. */
  sells24h?: number | null;
  /** Reference time for age computation (defaults to now). */
  now?: number;
}

export interface RiskFactors {
  liquidity: number;
  volatility: number;
  turnover: number;
  age: number;
  flow: number;
}

export interface RiskResult {
  score: number;
  tier: RiskTier;
  factors: RiskFactors;
}

export const RISK_FACTOR_MAX: RiskFactors = {
  liquidity: 35,
  volatility: 25,
  turnover: 15,
  age: 15,
  flow: 10,
};

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function riskTier(score: number): RiskTier {
  if (score >= 65) return "HIGH";
  if (score >= 35) return "MODERATE";
  return "LOW";
}

/** Liquidity depth: $10K or less → 35 pts, $10M or more → 0 pts (log-linear in between). */
function liquidityPoints(liquidityUsd: number | null): number {
  if (liquidityUsd === null || liquidityUsd <= 0) return RISK_FACTOR_MAX.liquidity;
  const t = (Math.log10(liquidityUsd) - 4) / 3; // 1e4 → 0, 1e7 → 1
  return RISK_FACTOR_MAX.liquidity * (1 - clamp(t, 0, 1));
}

/** Short-term volatility weighted toward the 1h move. */
function volatilityPoints(change1h: number | null | undefined, change24h: number | null | undefined): number {
  const h1 = Math.abs(change1h ?? 0);
  const h24 = Math.abs(change24h ?? 0);
  return clamp((h1 * 2 + h24 * 0.5) / 4, 0, RISK_FACTOR_MAX.volatility);
}

/**
 * Volume / liquidity turnover. Healthy pools turn over 0.2–2× per day.
 * Extreme turnover suggests wash trading / hot-potato flipping; near-zero turnover means a dead pool.
 */
function turnoverPoints(volume: number | null, liquidity: number | null): number {
  if (volume === null || liquidity === null || liquidity <= 0) return 8;
  const ratio = volume / liquidity;
  if (ratio > 10) return 15;
  if (ratio > 5) return 12;
  if (ratio > 2) return 6;
  if (ratio >= 0.2) return 0;
  if (ratio >= 0.05) return 5;
  return 10;
}

/** Pool age: brand-new pools carry rug / launch-dump risk. */
function agePoints(createdAt: string | null | undefined, now: number): number {
  if (!createdAt) return 5;
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return 5;
  const hours = (now - created) / 3_600_000;
  if (hours < 24) return 15;
  if (hours < 72) return 10;
  if (hours < 24 * 7) return 6;
  if (hours < 24 * 30) return 3;
  return 0;
}

/** Order-flow: sell-heavy imbalance and thin participation. */
function flowPoints(buys: number | null | undefined, sells: number | null | undefined): number {
  if (buys === null || buys === undefined || sells === null || sells === undefined) return 3;
  const total = buys + sells;
  if (total === 0) return RISK_FACTOR_MAX.flow;
  const imbalance = Math.abs(buys - sells) / total;
  const sellHeavy = sells > buys;
  let pts = imbalance * (sellHeavy ? 8 : 4);
  if (total < 50) pts += 4;
  else if (total < 200) pts += 2;
  return clamp(pts, 0, RISK_FACTOR_MAX.flow);
}

export function calculatePoolRiskScore(input: RiskInput): RiskResult {
  const now = input.now ?? Date.now();
  const factors: RiskFactors = {
    liquidity: liquidityPoints(input.liquidityUsd),
    volatility: volatilityPoints(input.change1h, input.change24h),
    turnover: turnoverPoints(input.volume24hUsd, input.liquidityUsd),
    age: agePoints(input.createdAt, now),
    flow: flowPoints(input.buys24h, input.sells24h),
  };
  const rounded: RiskFactors = {
    liquidity: Math.round(factors.liquidity),
    volatility: Math.round(factors.volatility),
    turnover: Math.round(factors.turnover),
    age: Math.round(factors.age),
    flow: Math.round(factors.flow),
  };
  const score = clamp(
    Math.round(factors.liquidity + factors.volatility + factors.turnover + factors.age + factors.flow),
    0,
    100,
  );
  return { score, tier: riskTier(score), factors: rounded };
}

/* ------------------------------------------------------------------------------------ */
/* Market Brief                                                                           */
/* ------------------------------------------------------------------------------------ */

export interface MarketBriefInput {
  symbol: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  change1h: number | null;
  change24h: number | null;
  buys24h: number | null;
  sells24h: number | null;
}

export type Signal = "positive" | "neutral" | "warning" | "negative";

export interface MarketBrief {
  headline: string;
  slippage: { signal: Signal; text: string; impact1k: number | null; impact10k: number | null };
  liquidity: { signal: Signal; text: string };
  momentum: { signal: Signal; label: string; text: string };
  verdict: { signal: Signal; text: string };
}

/**
 * Constant-product AMM price impact for a buy of `tradeUsd` against a pool whose
 * quote-side reserve is roughly half of total liquidity: impact ≈ x / (R/2 + x).
 */
export function estimatePriceImpact(tradeUsd: number, liquidityUsd: number | null): number | null {
  if (liquidityUsd === null || liquidityUsd <= 0) return null;
  const side = liquidityUsd / 2;
  return (tradeUsd / (side + tradeUsd)) * 100;
}

export function generateMarketBrief(input: MarketBriefInput, risk: RiskResult): MarketBrief {
  const { symbol, liquidityUsd, volume24hUsd, change1h, change24h, buys24h, sells24h } = input;

  // Slippage
  const impact1k = estimatePriceImpact(1_000, liquidityUsd);
  const impact10k = estimatePriceImpact(10_000, liquidityUsd);
  let slippage: MarketBrief["slippage"];
  if (impact10k === null) {
    slippage = { signal: "negative", text: "No measurable liquidity — any order size may move price unpredictably.", impact1k, impact10k };
  } else if (impact10k < 1) {
    slippage = { signal: "positive", text: `Deep book: a $10K buy moves price ~${impact10k.toFixed(2)}%. Size-friendly for active traders.`, impact1k, impact10k };
  } else if (impact10k < 5) {
    slippage = { signal: "neutral", text: `Moderate depth: $10K ≈ ${impact10k.toFixed(2)}% impact. Split large orders or use limit routing.`, impact1k, impact10k };
  } else if (impact10k < 15) {
    slippage = { signal: "warning", text: `Thin book: $10K ≈ ${impact10k.toFixed(1)}% impact. Keep size small and set tight slippage tolerance.`, impact1k, impact10k };
  } else {
    slippage = { signal: "negative", text: `Very thin: even $1K ≈ ${(impact1k ?? 0).toFixed(1)}% impact. Exits may be costly.`, impact1k, impact10k };
  }

  // Liquidity health
  const ratio = volume24hUsd !== null && liquidityUsd ? volume24hUsd / liquidityUsd : null;
  let liquidity: MarketBrief["liquidity"];
  if (ratio === null) {
    liquidity = { signal: "warning", text: "Insufficient data to assess pool turnover." };
  } else if (ratio > 10) {
    liquidity = { signal: "negative", text: `Turnover ${ratio.toFixed(1)}× liquidity in 24h — flags wash trading or a speculative frenzy.` };
  } else if (ratio > 2) {
    liquidity = { signal: "warning", text: `High turnover (${ratio.toFixed(1)}×). Liquidity is being worked hard; watch for LP withdrawals.` };
  } else if (ratio >= 0.2) {
    liquidity = { signal: "positive", text: `Healthy turnover (${ratio.toFixed(2)}×): volume is well supported by pooled reserves.` };
  } else {
    liquidity = { signal: "warning", text: `Low turnover (${ratio.toFixed(2)}×). Interest is fading; price discovery may be stale.` };
  }

  // Momentum
  const h1 = change1h ?? 0;
  const h24 = change24h ?? 0;
  const totalTx = (buys24h ?? 0) + (sells24h ?? 0);
  const buyShare = totalTx > 0 ? ((buys24h ?? 0) / totalTx) * 100 : null;
  let momentum: MarketBrief["momentum"];
  if (h24 > 20 && h1 > 0) {
    momentum = { signal: "positive", label: "Strong Uptrend", text: `${symbol} +${h24.toFixed(1)}% on the day with the last hour still green.` };
  } else if (h24 > 0 && h1 < -3) {
    momentum = { signal: "warning", label: "Fading Rally", text: `Up ${h24.toFixed(1)}% on 24h but ${h1.toFixed(1)}% in the last hour — momentum cooling.` };
  } else if (h24 < -20) {
    momentum = { signal: "negative", label: "Heavy Drawdown", text: `${symbol} ${h24.toFixed(1)}% in 24h. Avoid catching the knife without a reversal signal.` };
  } else if (h24 < 0 && h1 > 3) {
    momentum = { signal: "neutral", label: "Relief Bounce", text: `Recovering ${h1.toFixed(1)}% in the last hour after a ${h24.toFixed(1)}% day.` };
  } else if (h24 >= 8) {
    momentum = { signal: "positive", label: "Uptrend", text: `${symbol} +${h24.toFixed(1)}% over 24h, ${h1 >= 0 ? "+" : ""}${h1.toFixed(1)}% in the last hour.` };
  } else if (h24 <= -8) {
    momentum = { signal: "warning", label: "Downtrend", text: `${symbol} ${h24.toFixed(1)}% over 24h, ${h1 >= 0 ? "+" : ""}${h1.toFixed(1)}% in the last hour.` };
  } else {
    momentum = { signal: "neutral", label: "Range-Bound", text: `Mild ${h24 >= 0 ? "+" : ""}${h24.toFixed(1)}% move over 24h — no clear trend.` };
  }
  if (buyShare !== null) momentum.text += ` Buyers made ${buyShare.toFixed(0)}% of 24h transactions.`;

  // Verdict
  let verdict: MarketBrief["verdict"];
  if (risk.tier === "LOW") {
    verdict = { signal: "positive", text: `Risk ${risk.score}/100 — liquid and orderly. Suitable for standard position sizing.` };
  } else if (risk.tier === "MODERATE") {
    verdict = { signal: "warning", text: `Risk ${risk.score}/100 — tradable with discipline. Reduce size and predefine your exit.` };
  } else {
    verdict = { signal: "negative", text: `Risk ${risk.score}/100 — speculative long-tail asset. Treat as a lottery ticket; never size beyond what you can lose.` };
  }

  const headline =
    risk.tier === "HIGH"
      ? `${symbol}: high-risk long-tail setup`
      : risk.tier === "MODERATE"
        ? `${symbol}: tradable, with caution`
        : `${symbol}: liquid and orderly`;

  return { headline, slippage, liquidity, momentum, verdict };
}

/* ------------------------------------------------------------------------------------ */
/* RWA / tokenized asset analysis                                                         */
/* ------------------------------------------------------------------------------------ */

export interface AssetAnalysisInput {
  symbol: string;
  priceUsd: number | null;
  categories: string[];
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  athChangePct: number | null;
  /** Hourly closes, oldest first — used for realized volatility. */
  prices: number[];
  /** Benchmark 24h change for relative strength. */
  btcChange24h: number | null;
  solanaMint: string | null;
  solanaLiquidityUsd: number | null;
}

export interface AnalysisPoint {
  title: string;
  signal: Signal;
  text: string;
}

export interface AssetRiskFactors {
  volatility: number;
  liquidity: number;
  drawdown: number;
}
export const ASSET_FACTOR_MAX: AssetRiskFactors = { volatility: 45, liquidity: 30, drawdown: 25 };

export type AssetClass = "Stable-value" | "Commodity-backed" | "Tokenized equity" | "Volatile RWA";

export interface AssetAnalysis {
  assetClass: AssetClass;
  headline: string;
  points: AnalysisPoint[];
  risk: {
    score: number;
    tier: RiskTier;
    volatilityPct: number | null;
    turnoverPct: number | null;
    rangePct: number | null;
    factors: AssetRiskFactors;
  };
  verdict: AnalysisPoint;
}

/** Sample standard deviation of period-over-period % returns. */
export function realizedVolatility(prices: number[]): number | null {
  if (prices.length < 3) return null;
  const returns: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    if (prices[i - 1] > 0) returns.push(((prices[i] - prices[i - 1]) / prices[i - 1]) * 100);
  }
  if (returns.length < 2) return null;
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance);
}

function classifyAsset(input: AssetAnalysisInput, rangePct: number | null): AssetClass {
  const cats = input.categories.join(" ").toLowerCase();
  if (/gold|silver|commodit|precious metal/.test(cats)) return "Commodity-backed";
  if (/tokenized stock|equit|xstock/.test(cats)) return "Tokenized equity";
  if (/stablecoin|treasur|money market|bond|credit|heloc|yield-bearing|fixed income/.test(cats)) return "Stable-value";
  if (rangePct !== null && rangePct < 1.5 && input.priceUsd !== null && input.priceUsd > 0.5 && input.priceUsd < 2) return "Stable-value";
  return "Volatile RWA";
}

const CLASS_PHRASE: Record<AssetClass, string> = {
  "Stable-value": "stable-value asset",
  "Commodity-backed": "commodity-backed asset",
  "Tokenized equity": "tokenized equity",
  "Volatile RWA": "RWA-sector token",
};

const pct = (n: number | null, digits = 2) => (n === null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(digits)}%`);
const usdShort = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : `$${(n / 1e3).toFixed(1)}K`);

/**
 * Deterministic analysis for a tokenized real-world asset.
 * Risk 0–100 = realized volatility (0–45) + liquidity turnover (0–30) + drawdown from ATH (0–25).
 */
export function generateAssetAnalysis(input: AssetAnalysisInput): AssetAnalysis {
  const { symbol, prices } = input;
  const hi = prices.length ? Math.max(...prices) : null;
  const lo = prices.length ? Math.min(...prices) : null;
  const last = prices.length ? prices[prices.length - 1] : input.priceUsd;
  const rangePct = hi !== null && lo !== null && last ? ((hi - lo) / last) * 100 : null;
  // Hourly σ scaled by √24 so it reads as a familiar "typical daily move".
  const hourlyVol = realizedVolatility(prices);
  const volatilityPct = hourlyVol !== null ? hourlyVol * Math.sqrt(24) : null;
  const turnoverPct = input.volume24hUsd !== null && input.marketCapUsd ? (input.volume24hUsd / input.marketCapUsd) * 100 : null;
  const assetClass = classifyAsset(input, rangePct);
  const stable = assetClass === "Stable-value";
  const points: AnalysisPoint[] = [];

  // 1) Stability / volatility
  if (stable) {
    if (rangePct === null) {
      points.push({ title: "Price stability", signal: "warning", text: "Not enough price history to verify stability." });
    } else if (rangePct < 0.5) {
      points.push({ title: "Price stability", signal: "positive", text: `Tight 7d range of ${rangePct.toFixed(2)}% — behaving like the stable, yield-accruing instrument it represents.` });
    } else if (rangePct < 2) {
      points.push({ title: "Price stability", signal: "neutral", text: `7d range of ${rangePct.toFixed(2)}%. Small deviations are typical of NAV updates and secondary-market spreads.` });
    } else {
      points.push({ title: "Price stability", signal: "negative", text: `7d range of ${rangePct.toFixed(1)}% is unusually wide for a stable-value product — check redemption status and backing.` });
    }
  } else if (volatilityPct !== null) {
    const signal: Signal = volatilityPct < 1.5 ? "positive" : volatilityPct < 4 ? "neutral" : volatilityPct < 7 ? "warning" : "negative";
    points.push({
      title: "Volatility",
      signal,
      text: `Typical daily move ≈ ${volatilityPct.toFixed(2)}% (7d range ${rangePct?.toFixed(1) ?? "—"}%).${assetClass === "Commodity-backed" ? " Should track the underlying commodity closely." : ""}`,
    });
  }

  // 2) Liquidity
  if (turnoverPct === null) {
    points.push({ title: "Liquidity", signal: "warning", text: "Volume or market cap unavailable — liquidity can't be assessed." });
  } else if (turnoverPct < 0.2) {
    points.push({
      title: "Liquidity",
      signal: stable ? "neutral" : "warning",
      text: `Only ${turnoverPct.toFixed(2)}% of market cap traded in 24h.${stable ? " Common for tokenized treasuries and credit, where most flow is primary mint/redeem rather than exchange trading." : " Large exits may face wide spreads."}`,
    });
  } else if (turnoverPct < 3) {
    points.push({ title: "Liquidity", signal: "neutral", text: `Moderate turnover: ${turnoverPct.toFixed(2)}% of market cap traded in 24h.` });
  } else if (turnoverPct < 25) {
    points.push({ title: "Liquidity", signal: "positive", text: `Healthy turnover of ${turnoverPct.toFixed(1)}% of market cap — an active secondary market.` });
  } else {
    points.push({ title: "Liquidity", signal: "warning", text: `Turnover of ${turnoverPct.toFixed(0)}% of market cap signals speculative, momentum-driven trading.` });
  }

  // 3) Trend
  const c7 = input.change7d;
  const c30 = input.change30d;
  if (c7 !== null || c30 !== null) {
    const up = (c7 ?? 0) > 0 && (c30 ?? 0) > 0;
    const down = (c7 ?? 0) < 0 && (c30 ?? 0) < 0;
    const flat = Math.abs(c7 ?? 0) < 1 && Math.abs(c30 ?? 0) < 2;
    const label = flat ? "flat" : up ? "trending higher" : down ? "trending lower" : "mixed";
    points.push({
      title: "Trend",
      signal: flat ? "neutral" : up ? "positive" : down ? "negative" : "neutral",
      text: `${symbol} is ${label}: ${pct(c7)} over 7d, ${pct(c30)} over 30d.${stable && up ? " A slow upward drift is consistent with accrued yield." : ""}`,
    });
  }

  // 4) Relative strength vs BTC
  if (input.change24h !== null && input.btcChange24h !== null) {
    const spread = input.change24h - input.btcChange24h;
    points.push({
      title: "vs Bitcoin (24h)",
      signal: spread >= 0 ? "positive" : stable ? "neutral" : "warning",
      text: `${spread >= 0 ? "Outperforming" : "Underperforming"} BTC by ${Math.abs(spread).toFixed(2)} pp.${stable && spread < 0 ? " Expected in risk-on sessions — its job is to stay uncorrelated." : ""}`,
    });
  }

  // 5) Solana availability
  if (input.solanaMint) {
    const liq = input.solanaLiquidityUsd;
    points.push({
      title: "On Solana",
      signal: liq !== null && liq >= 100_000 ? "positive" : "neutral",
      text:
        liq !== null
          ? `Native SPL mint with ~${usdShort(liq)} of Solana DEX liquidity${liq < 100_000 ? " — thin, so size on-chain trades carefully" : ""}.`
          : "Available as an SPL token on Solana.",
    });
  } else {
    points.push({ title: "On Solana", signal: "neutral", text: "No native Solana mint listed — access may require bridging or another chain." });
  }

  // Risk score
  const volPts = volatilityPct === null ? 20 : Math.min(45, volatilityPct * 6);
  const liqPts =
    turnoverPct === null ? 15 : turnoverPct < 0.2 ? (stable ? 8 : 20) : turnoverPct < 1 ? 10 : turnoverPct > 50 ? 18 : 2;
  const ddPts = input.athChangePct === null ? 8 : Math.min(25, Math.abs(Math.min(0, input.athChangePct)) / 3);
  const score = Math.round(Math.min(100, volPts + liqPts + ddPts));
  const tier = riskTier(score);

  let verdict: AnalysisPoint;
  if (tier === "LOW") {
    verdict = {
      title: "Verdict",
      signal: "positive",
      text: stable
        ? `Risk ${score}/100 — defensive, yield-style exposure. Works as a portfolio stabilizer; the main risks are issuer and redemption, not price.`
        : `Risk ${score}/100 — orderly and liquid. Suitable for a core, longer-horizon allocation.`,
    };
  } else if (tier === "MODERATE") {
    verdict = { title: "Verdict", signal: "warning", text: `Risk ${score}/100 — moderate. Size positions conservatively and check liquidity before large entries or exits.` };
  } else {
    verdict = { title: "Verdict", signal: "negative", text: `Risk ${score}/100 — high. Behaves more like a speculative token than a stable real-world asset.` };
  }

  const headline = stable
    ? `${symbol}: stable-value asset ${tier === "LOW" ? "holding steady" : "showing stress"}`
    : `${symbol}: ${CLASS_PHRASE[assetClass]} with ${tier.toLowerCase()} risk`;

  const factors: AssetRiskFactors = { volatility: Math.round(volPts), liquidity: Math.round(liqPts), drawdown: Math.round(ddPts) };
  return { assetClass, headline, points, risk: { score, tier, volatilityPct, turnoverPct, rangePct, factors }, verdict };
}

/* ------------------------------------------------------------------------------------ */
/* Contract safety                                                                        */
/* ------------------------------------------------------------------------------------ */

/** Token-2022 extensions that give the issuer power over holders' tokens. */
export interface TokenExtensionFlags {
  /** A permanent delegate can move or burn tokens from any account. */
  permanentDelegate: boolean;
  /** A transfer hook runs issuer-controlled code on every transfer. */
  transferHook: boolean;
  /** Highest configured transfer fee in basis points (null when there is none). */
  transferFeeBps: number | null;
  /** Tokens cannot be transferred at all. */
  nonTransferable: boolean;
  /** New token accounts start frozen. */
  defaultFrozen: boolean;
}

export interface ContractRiskInput {
  /** true = the mint authority can still create new supply. null = unknown. */
  mintAuthorityActive: boolean | null;
  /** true = the freeze authority can still freeze holders' accounts. null = unknown. */
  freezeAuthorityActive: boolean | null;
  /** Share of supply held by the 10 largest holders, in percent. */
  top10HoldersPct: number | null;
  holdersCount: number | null;
  honeypot: "yes" | "no" | "unknown";
  /** Token-2022 extension flags; null for classic SPL tokens or when unknown. */
  extensions: TokenExtensionFlags | null;
}

export interface ContractRiskFactors {
  mintAuthority: number;
  freezeAuthority: number;
  concentration: number;
  holders: number;
  extensions: number;
  honeypot: number;
}

export const CONTRACT_FACTOR_MAX: ContractRiskFactors = {
  mintAuthority: 25,
  freezeAuthority: 20,
  concentration: 20,
  holders: 10,
  extensions: 15,
  honeypot: 10,
};

/** Critical flags put the token in the HIGH tier no matter what the other factors say. */
export const CONTRACT_CRITICAL_FLOOR = 65;

export type CheckStatus = "pass" | "warn" | "fail" | "unknown";

export interface ContractCheck {
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface ContractRiskResult {
  score: number;
  tier: RiskTier;
  factors: ContractRiskFactors;
  checks: ContractCheck[];
  /** Names of the critical flags that triggered the HIGH-tier floor. */
  critical: string[];
}

/**
 * Deterministic 0–100 contract-safety score for an SPL / Token-2022 mint.
 *
 *   score = mint authority (0–25) + freeze authority (0–20) + top-10 concentration (0–20)
 *         + holder count (0–10) + Token-2022 extensions (0–15) + honeypot (0–10)
 *
 * A honeypot flag, a permanent delegate or a non-transferable mint raises the score to at
 * least 65 (HIGH), because each one can trap or take holders' tokens outright.
 */
export function calculateContractRisk(input: ContractRiskInput): ContractRiskResult {
  const { mintAuthorityActive, freezeAuthorityActive, top10HoldersPct, holdersCount, honeypot, extensions } = input;
  const checks: ContractCheck[] = [];

  const mintAuthority = mintAuthorityActive === null ? 8 : mintAuthorityActive ? CONTRACT_FACTOR_MAX.mintAuthority : 0;
  checks.push(
    mintAuthorityActive === null
      ? { label: "Mint authority", status: "unknown", detail: "Couldn't confirm whether new supply can be minted." }
      : mintAuthorityActive
        ? { label: "Mint authority", status: "fail", detail: "Active — the issuer can still mint new supply and dilute holders." }
        : { label: "Mint authority", status: "pass", detail: "Renounced — total supply is fixed." },
  );

  const freezeAuthority = freezeAuthorityActive === null ? 6 : freezeAuthorityActive ? CONTRACT_FACTOR_MAX.freezeAuthority : 0;
  checks.push(
    freezeAuthorityActive === null
      ? { label: "Freeze authority", status: "unknown", detail: "Couldn't confirm whether accounts can be frozen." }
      : freezeAuthorityActive
        ? { label: "Freeze authority", status: "fail", detail: "Active — the issuer can freeze any holder's tokens." }
        : { label: "Freeze authority", status: "pass", detail: "Renounced — holders' accounts can't be frozen." },
  );

  // Top-10 share: 20% or less = 0 pts, 80% or more = 20 pts, linear in between.
  const concentration =
    top10HoldersPct === null ? 8 : CONTRACT_FACTOR_MAX.concentration * clamp((top10HoldersPct - 20) / 60, 0, 1);
  checks.push(
    top10HoldersPct === null
      ? { label: "Holder concentration", status: "unknown", detail: "Top-holder data unavailable." }
      : {
          label: "Holder concentration",
          status: top10HoldersPct >= 60 ? "fail" : top10HoldersPct >= 35 ? "warn" : "pass",
          detail: `Top 10 holders own ${top10HoldersPct.toFixed(1)}% of supply.`,
        },
  );

  const holders =
    holdersCount === null ? 4 : holdersCount < 100 ? 10 : holdersCount < 1_000 ? 6 : holdersCount < 10_000 ? 3 : 0;
  checks.push(
    holdersCount === null
      ? { label: "Holder count", status: "unknown", detail: "Holder count unavailable." }
      : {
          label: "Holder count",
          status: holdersCount < 100 ? "fail" : holdersCount < 1_000 ? "warn" : "pass",
          detail: `${holdersCount.toLocaleString("en-US")} holders.`,
        },
  );

  const critical: string[] = [];
  let extPts = 0;
  if (extensions) {
    const found: string[] = [];
    if (extensions.permanentDelegate) {
      extPts += 15;
      found.push("permanent delegate (can move or burn anyone's tokens)");
      critical.push("permanent delegate");
    }
    if (extensions.nonTransferable) {
      extPts += 15;
      found.push("non-transferable");
      critical.push("non-transferable");
    }
    if (extensions.transferHook) {
      extPts += 10;
      found.push("transfer hook (issuer code runs on every transfer)");
    }
    if (extensions.defaultFrozen) {
      extPts += 10;
      found.push("new accounts start frozen");
    }
    if (extensions.transferFeeBps !== null && extensions.transferFeeBps > 0) {
      extPts += extensions.transferFeeBps >= 500 ? 15 : 8;
      found.push(`${(extensions.transferFeeBps / 100).toFixed(2)}% transfer fee`);
    }
    checks.push(
      found.length === 0
        ? { label: "Token-2022 extensions", status: "pass", detail: "No risky extensions enabled." }
        : { label: "Token-2022 extensions", status: critical.length > 0 ? "fail" : "warn", detail: `Enabled: ${found.join(", ")}.` },
    );
  }
  const extensionPts = Math.min(CONTRACT_FACTOR_MAX.extensions, extPts);

  const honeypotPts = honeypot === "yes" ? CONTRACT_FACTOR_MAX.honeypot : 0;
  if (honeypot === "yes") critical.push("honeypot");
  checks.push(
    honeypot === "yes"
      ? { label: "Honeypot", status: "fail", detail: "Flagged as a honeypot — selling may be blocked." }
      : honeypot === "no"
        ? { label: "Honeypot", status: "pass", detail: "Not flagged as a honeypot." }
        : { label: "Honeypot", status: "unknown", detail: "No honeypot check available." },
  );

  const raw = mintAuthority + freezeAuthority + concentration + holders + extensionPts + honeypotPts;
  let score = clamp(Math.round(raw), 0, 100);
  if (critical.length > 0) score = Math.max(score, CONTRACT_CRITICAL_FLOOR);

  const factors: ContractRiskFactors = {
    mintAuthority: Math.round(mintAuthority),
    freezeAuthority: Math.round(freezeAuthority),
    concentration: Math.round(concentration),
    holders: Math.round(holders),
    extensions: Math.round(extensionPts),
    honeypot: Math.round(honeypotPts),
  };
  return { score, tier: riskTier(score), factors, checks, critical };
}
