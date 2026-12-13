import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { nearestPrice, swapFromTx, tradesFromSwaps } from "../agent/chaincost.js";
import { averageCost } from "../agent/cost.js";
import { USDC_MINT, WSOL_MINT } from "../agent/constants.js";

const OWNER = "BUNwbMn4zG1eU6HHDxPmEPT2ue2EY5PazimFFqiRzeTK";
const MINT = "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump";
const tb = (mint: string, owner: string, ui: number) => ({ accountIndex: 3, mint, owner, uiTokenAmount: { amount: "0", decimals: 6, uiAmountString: String(ui) } });

function tx(over: { pre?: unknown[]; post?: unknown[]; preSol?: number; postSol?: number; fee?: number; err?: unknown; time?: number | null } = {}) {
  return {
    blockTime: over.time === undefined ? 1_797_000_000 : over.time,
    meta: { err: over.err ?? null, fee: over.fee ?? 5000, preBalances: [over.preSol ?? 1_000_000_000], postBalances: [over.postSol ?? 1_000_000_000], preTokenBalances: over.pre ?? [], postTokenBalances: over.post ?? [] },
    transaction: { signatures: ["SIG"], message: { accountKeys: [{ pubkey: new PublicKey(OWNER) }] } },
  } as never;
}

describe("swapFromTx", () => {
  it("reads a SOL-funded buy: units in, SOL out without the fee", () => {
    // owner paid 0.0183 SOL plus the 5000 lamport fee
    const sw = swapFromTx(tx({ post: [tb(MINT, OWNER, 18.2054)], preSol: 1_000_000_000, postSol: 1_000_000_000 - 18_300_000 - 5000 }), OWNER, MINT)!;
    expect(sw.units).toBeCloseTo(18.2054, 6);
    expect(sw.solSpent).toBeCloseTo(0.0183, 9);
    expect(sw.stableSpent).toBe(0);
  });

  it("does not count the rent that funds the owner's new token account as the price", () => {
    const t = tx({ post: [{ accountIndex: 1, mint: MINT, owner: OWNER, uiTokenAmount: { amount: "0", decimals: 6, uiAmountString: "18.2054" } }], preSol: 1_000_000_000, postSol: 1_000_000_000 - 18_286_311 - 754_475 - 105_000, fee: 105_000 }) as unknown as { meta: { preBalances: number[]; postBalances: number[] } };
    t.meta.preBalances = [1_000_000_000, 0];
    t.meta.postBalances = [1_000_000_000 - 18_286_311 - 754_475 - 105_000, 754_475];
    expect(swapFromTx(t as never, OWNER, MINT)!.solSpent).toBeCloseTo(0.018286311, 9);
  });

  it("counts wrapped SOL and stablecoins the owner gave up", () => {
    const sw = swapFromTx(tx({ pre: [tb(USDC_MINT, OWNER, 5), tb(WSOL_MINT, OWNER, 0.01)], post: [tb(MINT, OWNER, 3), tb(USDC_MINT, OWNER, 3.5), tb(WSOL_MINT, OWNER, 0)], postSol: 1_000_000_000 - 5000 }), OWNER, MINT)!;
    expect(sw.stableSpent).toBeCloseTo(1.5, 9);
    expect(sw.solSpent).toBeCloseTo(0.01, 9);
  });

  it("ignores other owners' balances, failed transactions and transactions that did not move the coin", () => {
    expect(swapFromTx(tx({ post: [tb(MINT, "SomeoneElse", 9)] }), OWNER, MINT)).toBeNull();
    expect(swapFromTx(tx({ post: [tb(MINT, OWNER, 9)], err: { x: 1 } }), OWNER, MINT)).toBeNull();
    expect(swapFromTx(tx({}), OWNER, MINT)).toBeNull();
    expect(swapFromTx(tx({ post: [tb(MINT, OWNER, 9)], time: null }), OWNER, MINT)).toBeNull();
  });
});

describe("pricing and the average cost", () => {
  const points: Array<[number, number]> = [[1_796_999_700_000, 50], [1_797_000_000_000, 57.6], [1_797_000_300_000, 58]];
  it("picks the nearest SOL price", () => expect(nearestPrice(points, 1_797_000_010)).toBe(57.6));

  it("prices SOL at the block time and stables at one dollar, then walks the cost", () => {
    const swaps = [
      { time: 1_797_000_000, tx: "a", units: 18.2054, solSpent: 0.0182, stableSpent: 0 },
      { time: 1_797_000_100, tx: "b", units: 10, solSpent: 0, stableSpent: 1 },
    ];
    const trades = tradesFromSwaps(swaps, MINT, (t) => nearestPrice(points, t));
    expect(trades[0]!.priceToUsd).toBeCloseTo((0.0182 * 57.6) / 18.2054, 9);
    const r = averageCost(MINT, trades, [], 28.2054);
    expect(r!.avgCostUsd).toBeCloseTo((0.0182 * 57.6 + 1) / 28.2054, 9);
  });

  it("leaves out a buy that cannot be priced, so the units check fails safe", () => {
    const trades = tradesFromSwaps([{ time: 1, tx: "a", units: 5, solSpent: 0.01, stableSpent: 0 }], MINT, () => null);
    expect(trades).toEqual([]);
    expect(averageCost(MINT, trades, [], 5)).toBeNull();
  });

  it("a transfer in (no spend) is not a purchase", () => {
    const trades = tradesFromSwaps([{ time: 1, tx: "a", units: 5, solSpent: 0, stableSpent: 0 }], MINT, () => 50);
    expect(trades).toEqual([]);
  });
});
