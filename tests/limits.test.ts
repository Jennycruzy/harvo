import { describe, expect, it } from "vitest";
import { judgeQuote, safetyFailure, fillAuthorities, sentenceFor } from "../agent/decide.js";
import { costLimitFor, limitNeeded, limitsFor, MAX_COST_PCT, worstCostPct } from "../agent/limits.js";
import { runChecks, type AccountState } from "../agent/checks.js";
import { plainCheck } from "../agent/checkwords.js";
import { buyBackQuote } from "../agent/build.js";
import type { Settings, TokenInfo } from "../agent/types.js";

const at = (maxCostPct: number): Settings => ({ owner: "O", coins: [], thresholdPct: 10, minLossUsd: 1, maxCostPct, country: "US" });
const q = (returned: number, over: Record<string, unknown> = {}) => ({ soldValueUsd: 100, returnedValueUsd: returned, impliedPriceUsd: 1, cgPriceUsd: 1, assured: 0.99, lossUsd: 10_000, ...over });

describe("limits from the number the owner signed", () => {
  it("keeps the standard limits at 1% and below", () => {
    for (const x of [0.1, 0.5, 1]) expect(limitsFor(x)).toEqual({ costPct: x, priceGapPct: 1, minReturnPct: 99, raised: false });
  });
  it("derives every limit from an approved higher number", () => {
    expect(limitsFor(4.5)).toEqual({ costPct: 4.5, priceGapPct: 4.5, minReturnPct: 95.5, raised: true });
  });
  it("never goes above the highest limit, whatever a permission says", () => {
    expect(limitsFor(100)).toEqual(limitsFor(MAX_COST_PCT));
    expect(limitsFor(Infinity).costPct).toBe(0);
    expect(limitsFor(null as never).costPct).toBe(0);
    expect(judgeQuote(q(92), at(100))).toMatchObject({ ok: false, code: "COST_ABOVE_LIMIT" });
  });
  it("suggests the smallest half percent that fits, with room", () => {
    expect(limitNeeded(0.4, 0.3, 1.39)).toBe(1);
    expect(limitNeeded(3.13, 1.5, 3.71)).toBe(4);
    expect(limitNeeded(3.13, 1.5, 3.8)).toBe(4.5);
    expect(limitNeeded(5.7, 1, 5.95)).toBe(6);
    expect(limitNeeded(5.7, 1, 6.2)).toBeNull();
  });
});

describe("judging a quote", () => {
  it("still refuses a 3% round trip for a 1% permission", () => {
    expect(judgeQuote(q(97), at(1))).toMatchObject({ ok: false, code: "COST_ABOVE_LIMIT" });
    expect(judgeQuote(q(97, { impliedPriceUsd: 0.985 }), at(1))).toMatchObject({ ok: false, code: "PRICE_GAP" });
  });
  it("does not count slippage or the loss rule for a 1% permission", () => {
    expect(judgeQuote(q(99.2, { lossUsd: 1 }), at(1)).ok).toBe(true);
  });
  it("accepts it when the owner approved enough for fees and slippage together", () => {
    expect(judgeQuote(q(97, { impliedPriceUsd: 0.985 }), at(4)).ok).toBe(true);
    expect(worstCostPct(3, 0.99)).toBeCloseTo(3.97, 9);
    expect(judgeQuote(q(97), at(3.5))).toMatchObject({ ok: false, code: "COST_ABOVE_LIMIT" });
  });
  it("refuses when the loss is under 10 times the most it could cost", () => {
    expect(judgeQuote(q(97, { lossUsd: 39 }), at(4))).toMatchObject({ ok: false, code: "COST_VS_LOSS" });
    expect(judgeQuote(q(97, { lossUsd: 40 }), at(4)).ok).toBe(true);
  });
  it("a cheap round trip is not held to the loss rule just because the limit is higher", () => {
    expect(judgeQuote(q(99.5, { lossUsd: 2 }), at(4)).ok).toBe(true);
  });
  it("names the limit that applied", () => {
    expect(sentenceFor("PRICE_GAP")).toMatch(/more than 1%/);
    expect(sentenceFor("PRICE_GAP", 4)).toMatch(/more than 4%/);
    expect(sentenceFor("COST_ABOVE_LIMIT", 6)).toMatch(/6%, the highest limit/);
    expect(sentenceFor("COST_VS_LOSS")).toMatch(/10 times/);
  });
});

describe("the return check on the simulation", () => {
  const tok = (amount: bigint): AccountState => ({ lamports: 1n, program: "p", token: { owner: "O", mint: "M", amount } });
  const check = (back: bigint, minReturnPct?: number) => runChecks({
    simErr: null, pre: new Map([["SRC", tok(10_000n)]]), post: new Map([["SRC", tok(back)]]), ixs: [], signers: [], owner: "O", agent: "A",
    ownerSrcAta: "SRC", ownerDestAta: "SRC", agentCoinAta: "X", agentWsolAta: "Y", amountRaw: 10_000n, pack: "same", soldValueUsd: 1, receivedValueUsd: null, withApprove: false, destAtaCreated: false, minReturnPct,
  }).find((c) => c.name === "return")!;
  it("is 99% unless the owner approved less, and exact to the unit", () => {
    expect(check(9_900n).pass).toBe(true);
    expect(check(9_899n).pass).toBe(false);
    expect(check(9_550n, 95.5).pass).toBe(true);
    expect(check(9_549n, 95.5).pass).toBe(false);
  });
  it("tells the owner the share that applied", () => {
    expect(plainCheck("return", true, check(9_900n).detail, 0, "X").sentence).toMatch(/which is 99% of what was sold/);
    expect(plainCheck("return", true, check(9_600n, 95.5).detail, 0, "X").sentence).toMatch(/which is 95\.5% of what was sold/);
  });
});

describe("authorities CoinGecko does not know", () => {
  const info: TokenInfo = { gtScore: 60, mintAuthority: "unknown", freezeAuthority: "unknown", isHoneypot: "no", categories: [], categoryIds: [], coingeckoCoinId: null };
  it("passes when the mint itself says there is none", () => {
    expect(safetyFailure(info, 50_000)).toMatch(/could not be read/);
    expect(safetyFailure(fillAuthorities(info, { mintAuthority: "no", freezeAuthority: "no" }), 50_000)).toBeNull();
  });
  it("still fails when the mint says the issuer can mint or freeze, or could not be read", () => {
    expect(safetyFailure(fillAuthorities(info, { mintAuthority: "yes", freezeAuthority: "no" }), 50_000)).toMatch(/create more/);
    expect(safetyFailure(fillAuthorities(info, { mintAuthority: "no", freezeAuthority: "yes" }), 50_000)).toMatch(/freeze/);
    expect(safetyFailure(fillAuthorities(info, { mintAuthority: "unknown", freezeAuthority: "unknown" }), 50_000)).toMatch(/could not be read/);
  });
  it("never overrides an answer CoinGecko gave", () => {
    expect(fillAuthorities({ ...info, mintAuthority: "yes" }, { mintAuthority: "no", freezeAuthority: "no" }).mintAuthority).toBe("yes");
  });
});

describe("the buy back route", () => {
  const quote = (other: number | null, best: number | null, bestOn = "Pump.fun Amm") => (async (q: { excludeDexes?: string[] }) => {
    const out = q.excludeDexes ? other : best;
    if (out === null) throw new Error("NO_ROUTES_FOUND");
    return { outAmount: String(out), routePlan: [{ swapInfo: { ammKey: "k", label: q.excludeDexes ? "Meteora DLMM" : bestOn } }] };
  }) as never;
  const ask = (q: never) => buyBackQuote({ inputMint: "A", outputMint: "B", amount: "1", slippageBps: 50 }, ["Pump.fun Amm"], q);
  it("does not take a nearly empty pool just because it is a different one", async () => {
    expect(await ask(quote(6975, 9605))).toMatchObject({ quote: { outAmount: "9605" }, sameVenue: true, excluded: [] });
  });
  it("uses another venue when the price is about the same", async () => {
    expect(await ask(quote(9590, 9605))).toMatchObject({ quote: { outAmount: "9590" }, sameVenue: false });
  });
  it("uses whichever exists, and fails when neither does", async () => {
    expect(await ask(quote(null, 9605))).toMatchObject({ sameVenue: true });
    expect(await ask(quote(9000, null))).toMatchObject({ sameVenue: false });
    await expect(ask(quote(null, null))).rejects.toThrow(/NO_ROUTES/);
  });
  it("never settles for the other venue when the best price could not be read", async () => {
    const flaky = (async (q: { excludeDexes?: string[] }) => { if (!q.excludeDexes) throw new Error("Jupiter /quote failed: 429 slow down"); return { outAmount: "7000", routePlan: [] }; }) as never;
    await expect(ask(flaky)).rejects.toThrow(/429/);
  });
  it("only says same venue when it is", async () => {
    expect((await ask(quote(null, 9605, "Orca"))).sameVenue).toBe(false);
  });
});

describe("the 31-day pack", () => {
  it("never uses a raised limit, because it trades twice", () => {
    expect(costLimitFor(6, "wait31")).toBe(1);
    expect(costLimitFor(0.5, "wait31")).toBe(0.5);
    expect(costLimitFor(6, "same")).toBe(6);
    expect(costLimitFor(6, "twin")).toBe(6);
  });
});
