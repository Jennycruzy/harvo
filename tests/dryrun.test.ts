import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = ["AAA", "BBB", "CCC", "DDD", "EEE"].map((symbol, i) => ({
  mint: `Mint${symbol}`, symbol, name: symbol, decimals: 6, units: 1, balanceRaw: "1000000", ata: `Ata${symbol}`, tokenProgram: "p",
  priceUsd: 1, valueUsd: 1, avgCostUsd: 10, lossUsd: 100 - i, lossPct: 90, eligible: true, reason: null, note: null, poolReserveUsd: 1_000_000,
}));
const results: Record<string, { ok: boolean; code?: string }> = {};
const prepared: string[] = [];

vi.mock("../agent/portfolio.js", () => ({ portfolio: async () => ({ wallet: "W", rows, belowCostCount: rows.length, totalLossUsd: 0, refs: [] }) }));
vi.mock("../agent/onchain.js", () => ({ readTokenAccount: async () => ({ balance: 1_000_000n }), withChainAuthorities: async (_c: never, _m: string, info: unknown) => ({ info, fromChain: false }) }));
vi.mock("../agent/harvest.js", () => ({
  prepareHarvest: async (r: { coin: { symbol: string } }) => {
    prepared.push(r.coin.symbol);
    const x = results[r.coin.symbol]!;
    return x.ok ? { ok: true, partial: { checks: [] } } : { ok: false, code: x.code, partial: {} };
  },
}));

const { dryRun, noneCanHarvest, MAX_DRY_RUN_COINS } = await import("../agent/dryrun.js");
const cg = {
  refs: [],
  solUsd: async () => ({ json: { solana: { usd: 100 } } }),
  tokenInfo: async () => ({ json: { data: { attributes: { gt_score: 80, mint_authority: "no", freeze_authority: "no", is_honeypot: "no" } } } }),
} as never;

beforeEach(() => { prepared.length = 0; for (const k of Object.keys(results)) delete results[k]; });

describe("dry run walk", () => {
  it("shows the first coin in loss order whose simulation passes, not the biggest loss", async () => {
    results.AAA = { ok: false, code: "NO_ROUTE" };
    results.BBB = { ok: false, code: "PRICE_GAP" };
    results.CCC = { ok: true };
    const r = await dryRun({} as never, cg, "W");
    expect(r.picked?.symbol).toBe("CCC");
    expect(r.canHarvest).toBe(true);
    expect(r.outcome?.code).toBe("WOULD_HARVEST");
    expect(prepared).toEqual(["AAA", "BBB", "CCC"]);
    expect(r.tried.map((t) => t.code)).toEqual(["NO_ROUTE", "PRICE_GAP", "WOULD_HARVEST"]);
  });
  it("reports each step in order as it starts, in plain words", async () => {
    results.AAA = { ok: false, code: "NO_ROUTE" };
    results.BBB = { ok: true };
    const steps: string[] = [];
    await dryRun({} as never, cg, "W", undefined, undefined, undefined, (m) => steps.push(m));
    expect(steps[0]).toMatch(/^Reading your coins and what you paid for them from CoinGecko/);
    expect(steps[1]).toMatch(/^Found 5 coins below cost/);
    expect(steps.findIndex((m) => /^AAA: reading its price/.test(m))).toBeLessThan(steps.findIndex((m) => /^AAA: getting the swap route.*7 checks/.test(m)));
    expect(steps).toContain("AAA: did not pass (NO_ROUTE)");
    expect(steps).toContain("BBB: every check passed");
    expect(steps.at(-1)).toBe("Writing the reason in plain words");
    expect(steps.some((m) => /CCC/.test(m))).toBe(false);
  });
  it("stops at the cap and shows the biggest loss with its failure when none passes", async () => {
    for (const s of ["AAA", "BBB", "CCC", "DDD", "EEE"]) results[s] = { ok: false, code: "PRICE_GAP" };
    results.AAA = { ok: false, code: "NO_ROUTE" };
    const r = await dryRun({} as never, cg, "W");
    expect(prepared.length).toBe(MAX_DRY_RUN_COINS);
    expect(r.canHarvest).toBe(false);
    expect(r.picked?.symbol).toBe("AAA");
    expect(r.outcome?.code).toBe("NO_ROUTE");
    const words = noneCanHarvest(r.tried);
    expect(words).toMatch(/^None of these coins can be harvested right now\./);
    expect(words).toMatch(/AAA: .*no route/);
    expect(words).toMatch(/BBB: .*differ by more than 1%/);
    expect(words).not.toMatch(/passes the checks/);
  });
});

describe("no similar coin", () => {
  it("says CoinGecko lists no category when the coin has none", async () => {
    const { noSimilarText } = await import("../agent/similartext.js");
    expect(noSimilarText("WETH", [], [])).toEqual({ line: "CoinGecko lists no category for WETH, so there is no group of similar coins to search.", items: [] });
  });
  it("names the check that stopped each of the top three candidates", async () => {
    const { noSimilarText } = await import("../agent/similartext.js");
    const r = (symbol: string, why: string) => ({ mint: symbol, symbol, category: "donald-trump", reserveUsd: 1, why });
    const out = noSimilarText("TRUMP", ["donald-trump", "us-presidential-election-2024"], [r("TA", "its pool holds $33,085, below the $250,000 minimum"), r("DJT", "CoinGecko trust score is below the floor"), r("X", "a"), r("Y", "b")]);
    expect(out.line).toContain("categories (donald trump and us presidential election 2024)");
    expect(out.items).toEqual(["TA: its pool holds $33,085, below the $250,000 minimum", "DJT: CoinGecko trust score is below the floor", "X: a"]);
  });
});
