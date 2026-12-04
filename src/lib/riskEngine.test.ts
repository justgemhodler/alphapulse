import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateContractRisk,
  calculatePoolRiskScore,
  CONTRACT_CRITICAL_FLOOR,
  estimatePriceImpact,
  generateAssetAnalysis,
  realizedVolatility,
  riskTier,
  type AssetAnalysisInput,
  type ContractRiskInput,
  type RiskInput,
} from "./riskEngine.ts";
import { parseExtensions } from "./mintSafety.ts";

const NOW = Date.parse("2026-12-04T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

describe("riskTier", () => {
  it("uses 0–34 LOW, 35–64 MODERATE, 65–100 HIGH", () => {
    assert.equal(riskTier(0), "LOW");
    assert.equal(riskTier(34), "LOW");
    assert.equal(riskTier(35), "MODERATE");
    assert.equal(riskTier(64), "MODERATE");
    assert.equal(riskTier(65), "HIGH");
    assert.equal(riskTier(100), "HIGH");
  });
});

describe("calculatePoolRiskScore", () => {
  it("matches the worked example from the submission (58, MODERATE)", () => {
    const result = calculatePoolRiskScore({
      liquidityUsd: 50_000,
      volume24hUsd: 400_000,
      change1h: 6,
      change24h: 40,
      createdAt: hoursAgo(30),
      buys24h: 1_200,
      sells24h: 1_500,
      now: NOW,
    });
    assert.equal(result.score, 58);
    assert.equal(result.tier, "MODERATE");
    assert.deepEqual(result.factors, { liquidity: 27, volatility: 8, turnover: 12, age: 10, flow: 1 });
  });

  it("scores a deep, calm, mature pool as LOW", () => {
    const result = calculatePoolRiskScore({
      liquidityUsd: 20_000_000,
      volume24hUsd: 5_000_000,
      change1h: 0.5,
      change24h: 1,
      createdAt: hoursAgo(24 * 60),
      buys24h: 5_000,
      sells24h: 5_000,
      now: NOW,
    });
    assert.equal(result.score, 0);
    assert.equal(result.tier, "LOW");
  });

  it("caps a brand-new, thin, wild pool at 100", () => {
    const result = calculatePoolRiskScore({
      liquidityUsd: 1_000,
      volume24hUsd: 50_000,
      change1h: 80,
      change24h: 300,
      createdAt: hoursAgo(1),
      buys24h: 0,
      sells24h: 10,
      now: NOW,
    });
    assert.equal(result.score, 100);
    assert.equal(result.tier, "HIGH");
    assert.deepEqual(result.factors, { liquidity: 35, volatility: 25, turnover: 15, age: 15, flow: 10 });
  });

  it("uses neutral defaults when data is missing", () => {
    const result = calculatePoolRiskScore({ liquidityUsd: null, volume24hUsd: null, now: NOW });
    // liquidity 35 (unknown = worst) + volatility 0 + turnover 8 + age 5 + flow 3
    assert.deepEqual(result.factors, { liquidity: 35, volatility: 0, turnover: 8, age: 5, flow: 3 });
    assert.equal(result.score, 51);
  });

  it("maps liquidity on a log scale between $10K and $10M", () => {
    const liq = (liquidityUsd: number) => calculatePoolRiskScore({ liquidityUsd, volume24hUsd: liquidityUsd, now: NOW }).factors.liquidity;
    assert.equal(liq(10_000), 35);
    assert.equal(liq(5_000), 35);
    assert.equal(liq(316_228), 17); // just past halfway in log terms: 35 × (1 − 0.50000004) = 17.4999…
    assert.equal(liq(10_000_000), 0);
    assert.equal(liq(50_000_000), 0);
  });

  it("scores volume/liquidity turnover by band", () => {
    const turnover = (ratio: number) =>
      calculatePoolRiskScore({ liquidityUsd: 1_000_000, volume24hUsd: 1_000_000 * ratio, now: NOW }).factors.turnover;
    assert.equal(turnover(11), 15);
    assert.equal(turnover(6), 12);
    assert.equal(turnover(3), 6);
    assert.equal(turnover(1), 0);
    assert.equal(turnover(0.2), 0);
    assert.equal(turnover(0.1), 5);
    assert.equal(turnover(0.01), 10);
  });

  it("scores pool age by band", () => {
    const age = (hours: number) => calculatePoolRiskScore({ liquidityUsd: 1e6, volume24hUsd: 1e6, createdAt: hoursAgo(hours), now: NOW }).factors.age;
    assert.equal(age(2), 15);
    assert.equal(age(48), 10);
    assert.equal(age(24 * 5), 6);
    assert.equal(age(24 * 20), 3);
    assert.equal(age(24 * 90), 0);
  });

  it("weights sell-heavy order flow twice as much as buy-heavy flow", () => {
    const flow = (buys: number, sells: number) =>
      calculatePoolRiskScore({ liquidityUsd: 1e6, volume24hUsd: 1e6, buys24h: buys, sells24h: sells, now: NOW }).factors.flow;
    assert.equal(flow(300, 100), 2);
    assert.equal(flow(100, 300), 4);
    assert.equal(flow(20, 20), 4); // balanced but thin (< 50 trades)
  });

  it("is deterministic", () => {
    const input: RiskInput = { liquidityUsd: 123_456, volume24hUsd: 654_321, change1h: -3.2, change24h: 12.5, createdAt: hoursAgo(100), buys24h: 410, sells24h: 388, now: NOW };
    assert.deepEqual(calculatePoolRiskScore(input), calculatePoolRiskScore({ ...input }));
  });

  it("keeps the score within 0–100 and equal to the factor sum (± rounding)", () => {
    for (let i = 0; i < 200; i++) {
      const r = calculatePoolRiskScore({
        liquidityUsd: 10 ** (2 + (i % 7)),
        volume24hUsd: 10 ** (1 + (i % 9)),
        change1h: (i % 41) - 20,
        change24h: (i % 83) - 40,
        createdAt: hoursAgo((i * 7) % 2_000),
        buys24h: (i * 13) % 900,
        sells24h: (i * 17) % 900,
        now: NOW,
      });
      assert.ok(r.score >= 0 && r.score <= 100);
      const sum = Object.values(r.factors).reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(Math.min(sum, 100) - r.score) <= 3, `score ${r.score} vs factor sum ${sum}`);
    }
  });
});

describe("estimatePriceImpact", () => {
  it("uses x / (R/2 + x)", () => {
    assert.equal(estimatePriceImpact(1_000, 50_000)?.toFixed(3), "3.846");
    assert.equal(estimatePriceImpact(10_000, 50_000)?.toFixed(3), "28.571");
  });

  it("returns null without liquidity", () => {
    assert.equal(estimatePriceImpact(1_000, null), null);
    assert.equal(estimatePriceImpact(1_000, 0), null);
  });
});

describe("realizedVolatility", () => {
  it("needs at least three prices", () => {
    assert.equal(realizedVolatility([]), null);
    assert.equal(realizedVolatility([1, 2]), null);
  });

  it("is zero for a flat series", () => {
    assert.equal(realizedVolatility([5, 5, 5, 5]), 0);
  });
});

describe("generateAssetAnalysis", () => {
  const base: AssetAnalysisInput = {
    symbol: "TEST",
    priceUsd: 1,
    categories: [],
    marketCapUsd: 1_000_000_000,
    volume24hUsd: 100_000,
    change24h: 0.01,
    change7d: 0.1,
    change30d: 0.4,
    athChangePct: -0.5,
    prices: Array.from({ length: 168 }, (_, i) => 1 + (i % 2) * 0.0001),
    btcChange24h: 2,
    solanaMint: null,
    solanaLiquidityUsd: null,
  };

  it("treats a tokenized treasury as stable-value and low risk", () => {
    const a = generateAssetAnalysis({ ...base, categories: ["Tokenized Treasury Bills"] });
    assert.equal(a.assetClass, "Stable-value");
    assert.equal(a.risk.tier, "LOW");
    assert.equal(a.risk.factors.liquidity, 8); // low exchange turnover is normal for treasuries
  });

  it("classifies gold-backed tokens as commodity-backed", () => {
    assert.equal(generateAssetAnalysis({ ...base, categories: ["Tokenized Gold"] }).assetClass, "Commodity-backed");
  });

  it("scores a volatile, deep-drawdown token as HIGH", () => {
    const prices = Array.from({ length: 168 }, (_, i) => 1 + Math.sin(i) * 0.08);
    const a = generateAssetAnalysis({ ...base, categories: ["Real World Assets (RWA)"], prices, athChangePct: -90, volume24hUsd: 1_000 });
    assert.equal(a.assetClass, "Volatile RWA");
    assert.equal(a.risk.tier, "HIGH");
  });
});

describe("calculateContractRisk", () => {
  const safe: ContractRiskInput = {
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    top10HoldersPct: 15,
    holdersCount: 50_000,
    honeypot: "no",
    extensions: null,
  };

  it("scores a renounced, well-distributed token as 0", () => {
    const r = calculateContractRisk(safe);
    assert.equal(r.score, 0);
    assert.equal(r.tier, "LOW");
    assert.ok(r.checks.every((c) => c.status === "pass"));
    assert.deepEqual(r.critical, []);
  });

  it("uses partial points when everything is unknown", () => {
    const r = calculateContractRisk({ mintAuthorityActive: null, freezeAuthorityActive: null, top10HoldersPct: null, holdersCount: null, honeypot: "unknown", extensions: null });
    assert.equal(r.score, 8 + 6 + 8 + 4);
    assert.ok(r.checks.every((c) => c.status === "unknown"));
  });

  it("scores active authorities, whale concentration and few holders as HIGH", () => {
    const r = calculateContractRisk({ ...safe, mintAuthorityActive: true, freezeAuthorityActive: true, top10HoldersPct: 80, holdersCount: 50 });
    assert.deepEqual(r.factors, { mintAuthority: 25, freezeAuthority: 20, concentration: 20, holders: 10, extensions: 0, honeypot: 0 });
    assert.equal(r.score, 75);
    assert.equal(r.tier, "HIGH");
  });

  it("raises a honeypot to the HIGH floor even when everything else is safe", () => {
    const r = calculateContractRisk({ ...safe, honeypot: "yes" });
    assert.equal(r.score, CONTRACT_CRITICAL_FLOOR);
    assert.equal(r.tier, "HIGH");
    assert.deepEqual(r.critical, ["honeypot"]);
  });

  it("raises a permanent delegate to the HIGH floor", () => {
    const r = calculateContractRisk({
      ...safe,
      extensions: { permanentDelegate: true, transferHook: false, transferFeeBps: null, nonTransferable: false, defaultFrozen: false },
    });
    assert.equal(r.score, CONTRACT_CRITICAL_FLOOR);
    assert.deepEqual(r.critical, ["permanent delegate"]);
  });

  it("caps non-critical extension points at 15", () => {
    const r = calculateContractRisk({
      ...safe,
      extensions: { permanentDelegate: false, transferHook: true, transferFeeBps: 600, nonTransferable: false, defaultFrozen: true },
    });
    assert.equal(r.factors.extensions, 15);
    assert.equal(r.score, 15);
    assert.equal(r.checks.find((c) => c.label === "Token-2022 extensions")?.status, "warn");
  });

  it("charges 8 points for a small transfer fee", () => {
    const r = calculateContractRisk({
      ...safe,
      extensions: { permanentDelegate: false, transferHook: false, transferFeeBps: 100, nonTransferable: false, defaultFrozen: false },
    });
    assert.equal(r.factors.extensions, 8);
  });
});

describe("parseExtensions", () => {
  it("reads a PYUSD-style Token-2022 mint", () => {
    const flags = parseExtensions([
      { extension: "permanentDelegate", state: { delegate: "DelegatE1111111111111111111111111111111111" } },
      { extension: "transferHook", state: { authority: "Auth1111111111111111111111111111111111111", programId: null } },
      { extension: "transferFeeConfig", state: { olderTransferFee: { transferFeeBasisPoints: 0 }, newerTransferFee: { transferFeeBasisPoints: 0 } } },
      { extension: "metadataPointer", state: {} },
    ]);
    assert.deepEqual(flags, { permanentDelegate: true, transferHook: false, transferFeeBps: null, nonTransferable: false, defaultFrozen: false });
  });

  it("takes the higher of the older and newer transfer fee", () => {
    const flags = parseExtensions([
      { extension: "transferFeeConfig", state: { olderTransferFee: { transferFeeBasisPoints: 50 }, newerTransferFee: { transferFeeBasisPoints: 120 } } },
    ]);
    assert.equal(flags.transferFeeBps, 120);
  });

  it("detects non-transferable mints and frozen default account state", () => {
    const flags = parseExtensions([{ extension: "nonTransferable" }, { extension: "defaultAccountState", state: { accountState: "frozen" } }]);
    assert.equal(flags.nonTransferable, true);
    assert.equal(flags.defaultFrozen, true);
    assert.equal(parseExtensions([{ extension: "defaultAccountState", state: { accountState: "initialized" } }]).defaultFrozen, false);
  });

  it("returns all-false flags for anything that isn't an extension list", () => {
    assert.deepEqual(parseExtensions(undefined), { permanentDelegate: false, transferHook: false, transferFeeBps: null, nonTransferable: false, defaultFrozen: false });
  });
});
