import { describe, expect, it } from "vitest";
import { judgeQuote, mintAuthorityAccepted, mintAuthorityGaps, safetyFailure, safetyNote, screen, sentenceFor, slippageBps, type ScreenInput } from "../agent/decide.js";
import { AGENT_ADDRESS } from "../agent/constants.js";
import type { TokenInfo } from "../agent/types.js";

const goodInfo: TokenInfo = {
  gtScore: 80,
  mintAuthority: "no",
  freezeAuthority: "no",
  isHoneypot: "unknown",
  categories: [],
  categoryIds: [],
  coingeckoCoinId: null,
};

const base = (over: Partial<ScreenInput> = {}): ScreenInput => ({
  settings: { owner: "Owner1111111111111111111111111111111111111", coins: [], thresholdPct: 10, minLossUsd: 1, maxCostPct: 1, country: "US" },
  coin: { mint: "Mint", symbol: "WIF", decimals: 6, ata: "Ata", budget: "1000000000", pack: "same" },
  agent: AGENT_ADDRESS,
  onchain: { delegate: AGENT_ADDRESS, delegatedAmount: 500_000_000n, balance: 800_000_000n },
  cg: { avgCostUsd: 1, priceUsd: 0.5, info: goodInfo, poolReserveUsd: 10_000_000 },
  harvestedToday: false,
  spentRaw: 0n,
  ...over,
});

describe("screen", () => {
  it("proceeds when down past the threshold with enough budget", () => {
    const r = screen(base());
    expect(r.proceed).toBe(true);
    if (r.proceed) {
      expect(r.amountRaw).toBe(500_000_000n);
      expect(r.numbers.units).toBe(500);
      expect(r.numbers.lossUsd).toBe(250);
      expect(r.numbers.lossPct).toBe(50);
    }
  });

  it("reports NOTHING_TO_DO when the coin is not down enough", () => {
    const r = screen(base({ cg: { ...base().cg, priceUsd: 0.95 } }));
    expect(r).toMatchObject({ proceed: false, code: "NOTHING_TO_DO" });
  });

  it("reports NOTHING_TO_DO when the coin is above cost", () => {
    expect(screen(base({ cg: { ...base().cg, priceUsd: 2 } }))).toMatchObject({ code: "NOTHING_TO_DO" });
  });

  it("reports BELOW_MIN_LOSS when the dollar loss is small", () => {
    const r = screen(base({ onchain: { delegate: AGENT_ADDRESS, delegatedAmount: 1_000_000n, balance: 1_000_000n } }));
    expect(r).toMatchObject({ code: "BELOW_MIN_LOSS" });
  });

  it("stops when the delegate is another address", () => {
    expect(screen(base({ onchain: { ...base().onchain, delegate: "Other" } }))).toMatchObject({ code: "DELEGATE_REPLACED" });
  });

  it("tells a revoked permission from a used-up one", () => {
    expect(screen(base({ onchain: { ...base().onchain, delegate: null } }))).toMatchObject({ code: "REVOKED" });
    expect(screen(base({ onchain: { ...base().onchain, delegate: null }, spentRaw: 1_000_000_000n }))).toMatchObject({ code: "BUDGET_SPENT" });
  });

  it("reports BUDGET_SPENT when nothing is left to move", () => {
    expect(screen(base({ onchain: { ...base().onchain, delegatedAmount: 0n } }))).toMatchObject({ code: "BUDGET_SPENT" });
  });

  it("reports ALREADY_TODAY", () => {
    expect(screen(base({ harvestedToday: true }))).toMatchObject({ code: "ALREADY_TODAY" });
  });

  it("reports COST_UNKNOWN when CoinGecko has no average cost", () => {
    expect(screen(base({ cg: { ...base().cg, avgCostUsd: null } }))).toMatchObject({ code: "COST_UNKNOWN" });
    expect(screen(base({ cg: { ...base().cg, avgCostUsd: 0 } }))).toMatchObject({ code: "COST_UNKNOWN" });
  });

  it("reports SAFETY_CHECK on each failing field", () => {
    const fails: Array<Partial<TokenInfo>> = [
      { mintAuthority: "yes" },
      { mintAuthority: "unknown" },
      { freezeAuthority: "yes" },
      { isHoneypot: "yes" },
      { gtScore: 10 },
      { gtScore: null },
    ];
    for (const f of fails) {
      expect(screen(base({ cg: { ...base().cg, info: { ...goodInfo, ...f } } }))).toMatchObject({ code: "SAFETY_CHECK" });
    }
    expect(screen(base({ cg: { ...base().cg, info: null } }))).toMatchObject({ code: "SAFETY_CHECK" });
    expect(screen(base({ cg: { ...base().cg, poolReserveUsd: 500 } }))).toMatchObject({ code: "SAFETY_CHECK" });
  });

  it("limits the trade to half a percent of the pool", () => {
    // 0.5% of $10,000 reserve = $50 at $0.5 = 100 units
    const r = screen(base({ cg: { ...base().cg, poolReserveUsd: 10_000 } }));
    expect(r.proceed).toBe(true);
    if (r.proceed) expect(r.amountRaw).toBe(100_000_000n);
  });

  it("reports SIZE_CAP when the pool limit leaves too small a loss", () => {
    const b = base();
    const r = screen(base({ settings: { ...b.settings, minLossUsd: 100 }, cg: { ...b.cg, poolReserveUsd: 10_000 } }));
    expect(r).toMatchObject({ proceed: false, code: "SIZE_CAP" });
  });

  it("never trades more than the owner granted for the coin", () => {
    const r = screen(base({ coin: { ...base().coin, budget: "100000000" } }));
    expect(r.proceed && r.amountRaw).toBe(100_000_000n);
  });

  it("never trades more than the owner holds", () => {
    const r = screen(base({ onchain: { ...base().onchain, balance: 20_000_000n } }));
    expect(r.proceed && r.amountRaw).toBe(20_000_000n);
  });

  it("is deterministic", () => {
    expect(JSON.stringify(screen(base()), (_k, v) => (typeof v === "bigint" ? v.toString() : v))).toBe(
      JSON.stringify(screen(base()), (_k, v) => (typeof v === "bigint" ? v.toString() : v)),
    );
  });
});

describe("mint authority rule", () => {
  const listed = { ...goodInfo, mintAuthority: "yes" as const, gtScore: 75, coingeckoCoinId: "jito-staked-sol" };
  it("accepts a live mint authority for a listed, trusted coin with a deep pool, and says why", () => {
    expect(safetyFailure(listed, 2_000_000)).toBeNull();
    const note = safetyNote(listed, 2_000_000)!;
    expect(note).toMatch(/accepted here because CoinGecko lists it as a coin \(jito-staked-sol\), its trust score is 75 \(70 or more\) and its pool holds \$2,000,000 \(\$1M or more\)/);
  });
  it("still fails when any condition is missing", () => {
    expect(safetyFailure({ ...listed, coingeckoCoinId: null }, 2_000_000)).toMatch(/create more/);
    expect(safetyFailure({ ...listed, gtScore: 69 }, 2_000_000)).toMatch(/create more/);
    expect(safetyFailure(listed, 900_000)).toMatch(/create more/);
  });
  it("says which part of the rule failed, and only that part", () => {
    expect(safetyFailure({ ...listed, coingeckoCoinId: null }, 2_000_000)).toMatch(/here CoinGecko does not list it as a coin$/);
    expect(safetyFailure({ ...listed, gtScore: 40.9 }, 2_000_000)).toMatch(/here its CoinGecko trust score is 41, below 70$/);
    expect(safetyFailure(listed, 941_842)).toMatch(/here its pool holds \$941,842, below \$1M$/);
    expect(safetyFailure({ ...listed, gtScore: 32.6 }, 941_842)).toMatch(/trust score is 33, below 70 and its pool holds/);
  });
  it("the rule and the gaps agree: no gaps exactly when the mint authority is accepted", () => {
    for (const [i, r] of [[listed, 2_000_000], [{ ...listed, gtScore: 69 }, 2_000_000], [listed, 999_999], [{ ...listed, coingeckoCoinId: null }, 5_000_000]] as const) {
      expect(mintAuthorityGaps(i, r).length === 0).toBe(mintAuthorityAccepted(i, r));
    }
  });
  it("a live freeze authority always fails", () => {
    expect(safetyFailure({ ...listed, freezeAuthority: "yes" }, 2_000_000)).toMatch(/freeze/);
  });
  it("a renounced mint authority needs no special rule", () => expect(safetyNote(goodInfo, 2_000_000)).toBeNull());
});

describe("safetyFailure", () => {
  it("passes a clean token", () => expect(safetyFailure(goodInfo, 50_000)).toBeNull());
  it("names the reason", () => expect(safetyFailure({ ...goodInfo, freezeAuthority: "yes" }, 50_000)).toMatch(/freeze/));
});

describe("judgeQuote", () => {
  const settings = base().settings;
  it("accepts a close price and a low cost", () => {
    const r = judgeQuote({ soldValueUsd: 100, returnedValueUsd: 99.7, impliedPriceUsd: 1.003, cgPriceUsd: 1 }, settings);
    expect(r.ok).toBe(true);
    expect(r.costPct).toBeCloseTo(0.3, 5);
  });
  it("rejects a price gap above 1%", () => {
    expect(judgeQuote({ soldValueUsd: 100, returnedValueUsd: 99.9, impliedPriceUsd: 1.02, cgPriceUsd: 1 }, settings)).toMatchObject({ ok: false, code: "PRICE_GAP" });
  });
  it("rejects when the pool price stream disagrees", () => {
    expect(judgeQuote({ soldValueUsd: 100, returnedValueUsd: 99.9, impliedPriceUsd: 1, cgPriceUsd: 1, streamPriceUsd: 1.05 }, settings)).toMatchObject({ ok: false, code: "PRICE_GAP" });
  });
  it("rejects a cost above the limit", () => {
    expect(judgeQuote({ soldValueUsd: 100, returnedValueUsd: 98, impliedPriceUsd: 1, cgPriceUsd: 1 }, settings)).toMatchObject({ ok: false, code: "COST_ABOVE_LIMIT" });
  });
});

describe("slippageBps", () => {
  it("is three times the impact but never above 0.5%", () => {
    expect(slippageBps(0.05)).toBe(15);
    expect(slippageBps(2)).toBe(50);
    expect(slippageBps(0)).toBe(10);
  });
});

describe("sentences", () => {
  it("has plain words for every code and for failed checks", () => {
    expect(sentenceFor("PRICE_GAP")).toMatch(/1%/);
    expect(sentenceFor("SIM_FAILED:owner_sol")).toMatch(/owner_sol/);
  });
});

describe("pool size rule", () => {
  it("passes a $7,100 pool when the sale is small next to it", () => {
    expect(safetyFailure(goodInfo, 7_100, 0.03)).toBeNull();
  });
  it("fails a pool under $1,000 and names both numbers", () => {
    expect(safetyFailure(goodInfo, 900, 0.03)).toMatch(/\$900.*\$1,000 minimum/);
  });
  it("fails a sale above 1% of the pool and says so", () => {
    expect(safetyFailure(goodInfo, 5_000, 60)).toMatch(/\$60.*more than 1%.*\$5,000 pool/);
  });
  it("accepts a sale of exactly 1% of the pool", () => {
    expect(safetyFailure(goodInfo, 5_000, 50)).toBeNull();
  });
  it("still fails on the trust score floor", () => {
    expect(safetyFailure({ ...goodInfo, gtScore: 39 }, 7_100, 0.03)).toMatch(/trust score/);
    expect(safetyFailure({ ...goodInfo, gtScore: null }, 7_100, 0.03)).toMatch(/trust score/);
  });
});

describe("loss on a coin that fell to cents", () => {
  it("books units x (average cost - sale price): $9.61 cost, $0.16 price, 1 unit is $9.45", () => {
    const r = screen(base({
      settings: { ...base().settings, minLossUsd: 1 },
      coin: { ...base().coin, decimals: 6, budget: "1000000" },
      onchain: { delegate: AGENT_ADDRESS, delegatedAmount: 1_000_000n, balance: 1_000_000n },
      cg: { avgCostUsd: 9.61, priceUsd: 0.16, info: goodInfo, poolReserveUsd: 1_500_000 },
    }));
    expect(r.proceed).toBe(true);
    expect(r.numbers.units).toBe(1);
    expect(r.numbers.lossUsd).toBeCloseTo(9.45, 6);
  });
  it("sizes a small pool by its share cap and still books the loss on what is sold", () => {
    // $1,500 pool: 0.5% is $7.50, which is 46.875 units at $0.16
    const r = screen(base({
      onchain: { delegate: AGENT_ADDRESS, delegatedAmount: 100_000_000n, balance: 100_000_000n },
      cg: { avgCostUsd: 9.61, priceUsd: 0.16, info: goodInfo, poolReserveUsd: 1_500 },
    }));
    expect(r.proceed).toBe(true);
    expect(r.numbers.units).toBeCloseTo(46.875, 3);
    expect(r.numbers.lossUsd).toBeCloseTo(46.875 * 9.45, 3);
  });
  it("refuses when the pool is under the minimum", () => {
    const r = screen(base({ cg: { avgCostUsd: 9.61, priceUsd: 0.16, info: goodInfo, poolReserveUsd: 900 } }));
    expect(r).toMatchObject({ proceed: false, code: "SAFETY_CHECK" });
  });
});

describe("no route", () => {
  it("has a plain sentence", () => expect(sentenceFor("NO_ROUTE")).toMatch(/no route for this coin/));
});
