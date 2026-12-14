import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { costAfterHarvests, landedHarvests, resetLookup, resetText, weightedCost, type LandedHarvest } from "../agent/costreset.js";
import { exportRows } from "../agent/export.js";
import { portfolio } from "../agent/portfolio.js";
import type { RunFile } from "../agent/record.js";

const OWNER = "OwnerOne";
const MINT = "CoinMint";
const h = (over: Partial<LandedHarvest> = {}): LandedHarvest => ({ run: 59, slot: "2026-12-14T19:30:02.857Z", tx: "SIG", avgBefore: 2, unitsBefore: 100, soldUnits: 100, rebuyUnits: 99, rebuyPriceUsd: 1, ...over });

describe("weightedCost", () => {
  it("a full sale leaves only the rebought units, at the harvest price", () => {
    expect(weightedCost(h(), 2)).toBeCloseTo(1, 9);
  });
  it("a partial sale weights the units kept at the old average and the rebought units at the harvest price", () => {
    // 60 kept at 2.00 and 39 rebought at 1.00: (120 + 39) / 99
    expect(weightedCost(h({ soldUnits: 40, rebuyUnits: 39 }), 2)).toBeCloseTo(159 / 99, 9);
  });
  it("nothing sold keeps the old average when nothing was rebought", () => {
    expect(weightedCost(h({ soldUnits: 0, rebuyUnits: 0 }), 2)).toBeCloseTo(2, 9);
  });
  it("is null when no coins are left", () => {
    expect(weightedCost(h({ rebuyUnits: 0 }), 2)).toBeNull();
  });
});

describe("costAfterHarvests", () => {
  it("is null with no landed harvest", () => {
    expect(costAfterHarvests([], 3)).toBeNull();
  });
  it("uses the average the agent recorded, falling back to the current one", () => {
    expect(costAfterHarvests([h({ avgBefore: null, soldUnits: 40, rebuyUnits: 39 })], 2)!.avgCostUsd).toBeCloseTo(159 / 99, 9);
  });
  it("chains harvests: the second starts from the first one's result when it has no average of its own", () => {
    const first = h({ run: 10, tx: "A", avgBefore: 2, soldUnits: 100, unitsBefore: 100, rebuyUnits: 100, rebuyPriceUsd: 1 });
    const second = h({ run: 12, tx: "B", avgBefore: null, unitsBefore: 100, soldUnits: 50, rebuyUnits: 50, rebuyPriceUsd: 0.5 });
    const r = costAfterHarvests([first, second], 9)!;
    expect(r.avgCostUsd).toBeCloseTo((50 * 1 + 50 * 0.5) / 100, 9);
    expect([r.run, r.tx]).toEqual([12, "B"]);
  });
});

const coin = (over: object = {}) => ({
  mint: MINT, symbol: "REAL", sentence: "", cg: [], code: "HARVESTED", tx: { signature: "SIG", status: "CONFIRMED" },
  numbers: { amountRaw: "100000000", priceUsd: 1, avgCostUsd: 2, lossUsd: 100 },
  before: { ownerUnits: "100000000" }, after: { ownerUnits: "99000000" },
  ...over,
});
const run = (n: number, coins: unknown[], owner = OWNER): RunFile => ({ n, slot: `2026-12-14T19:${String(n).padStart(2, "0")}:00Z`, mode: "live", owners: [{ owner, settingsHash: "h", coins }], hash: "x", prevHash: "y", memoSig: null }) as unknown as RunFile;

describe("landedHarvests", () => {
  it("reads units sold and rebought from the record", () => {
    const [x] = landedHarvests([run(59, [coin()])], OWNER, MINT, 6);
    expect(x).toMatchObject({ run: 59, tx: "SIG", avgBefore: 2, unitsBefore: 100, soldUnits: 100, rebuyUnits: 99, rebuyPriceUsd: 1 });
  });
  it("leaves out a harvest that was sent and never landed", () => {
    const pending = coin({ code: "PENDING", tx: { signature: "GONE", status: "PENDING" } });
    expect(landedHarvests([run(58, [pending])], OWNER, MINT, 6)).toEqual([]);
    expect(costAfterHarvests(landedHarvests([run(58, [pending])], OWNER, MINT, 6), 2)).toBeNull();
  });
  it("counts a sent harvest once the chain shows it landed", () => {
    const pending = coin({ code: "PENDING", tx: { signature: "LATE", status: "PENDING" } });
    expect(landedHarvests([run(58, [pending])], OWNER, MINT, 6, new Set(["LATE"]))).toHaveLength(1);
  });
  it("leaves out other owners, other coins and a buy back, and lists a signature once", () => {
    const runs = [run(58, [coin()]), run(59, [coin()]), run(60, [coin({ mint: "Other" })]), run(61, [coin()], "Someone"), run(62, [coin({ code: "REBOUGHT" })])];
    expect(landedHarvests(runs, OWNER, MINT, 6)).toHaveLength(1);
  });
});

describe("resetLookup and resetText", () => {
  it("replaces the cost with the reset one and names the run", () => {
    const r = resetLookup([run(59, [coin()])], OWNER)(MINT, 6, 2)!;
    expect(r.avgCostUsd).toBeCloseTo(1, 9);
    expect(resetText(r)).toBe("Cost reset by the Harvo harvest in run 59 on 14 Dec 2026");
  });
  it("is null for a coin that was never harvested", () => {
    expect(resetLookup([run(59, [coin()])], OWNER)("Another", 6, 2)).toBeNull();
  });
});

describe("the coin list after a harvest", () => {
  const mintAddr = Keypair.generate().publicKey.toBase58();
  const wallet = Keypair.generate().publicKey.toBase58();
  const conn = { getAccountInfo: async () => null } as never;
  const cg = (price: number, cost: number, units = 3840.746691) => ({
    walletBalances: async () => ({ json: { data: { attributes: { balances: [{ token_type: "spl", address: mintAddr, symbol: "REAL", name: "REAL", decimals: 6, balance_raw: String(Math.round(units * 1e6)), price_usd: String(price), value_usd: String(units * price) }] } } } }),
    walletPnl: async () => ({ json: { data: { attributes: { token_stats: [{ address: mintAddr, average_buy_price_usd: String(cost) }] } } } }),
    tokenInfo: async () => ({ json: {} }),
    tokenPools: async () => ({ json: {} }),
    refs: [],
  }) as never;
  const harvested = (over: object = {}, n = 59) => run(n, [coin({ mint: mintAddr, numbers: { amountRaw: "3860024983", priceUsd: 1.795e-5, avgCostUsd: 0.00145 }, before: { ownerUnits: "3860024983" }, after: { ownerUnits: "3840746691" }, ...over })], wallet);
  const reset = resetLookup([harvested()], wallet);

  it("without the reset the coin still looks like a loss", async () => {
    const pf = await portfolio(conn, cg(1.795e-5, 0.00145), wallet, 8);
    expect(pf.rows).toHaveLength(1);
    expect(pf.rows[0]!.lossUsd).toBeGreaterThan(5);
  });
  it("with the reset the loss is gone, so no loss is offered again, and the reset is named", async () => {
    const pf = await portfolio(conn, cg(1.795e-5, 0.00145), wallet, 8, reset);
    expect(pf.rows).toEqual([]);
    expect(pf.costResets).toHaveLength(1);
    expect(pf.costResets[0]).toMatchObject({ symbol: "REAL", run: 59 });
    expect(pf.costResets[0]!.avgCostUsd).toBeCloseTo(1.795e-5, 9);
  });
  it("a coin that falls after the reset is a loss again, measured from the reset cost and labelled", async () => {
    const big = harvested({ numbers: { amountRaw: "100000000", priceUsd: 1, avgCostUsd: 2 }, before: { ownerUnits: "100000000" }, after: { ownerUnits: "99000000" } });
    const pf = await portfolio(conn, cg(0.5, 2, 99), wallet, 8, resetLookup([big], wallet));
    expect(pf.rows).toHaveLength(1);
    expect(pf.rows[0]!.avgCostUsd).toBeCloseTo(1, 9);
    expect(pf.rows[0]!.lossUsd).toBeCloseTo(49.5, 2);
    expect(pf.rows[0]!.costReset).toMatchObject({ run: 59 });
  });
  it("a harvest that did not land changes nothing", async () => {
    const dropped = resetLookup([harvested({ code: "PENDING", tx: { signature: "GONE", status: "PENDING" }, after: { ownerUnits: "3860024983" } }, 58)], wallet);
    const pf = await portfolio(conn, cg(1.795e-5, 0.00145), wallet, 8, dropped);
    expect(pf.costResets).toEqual([]);
    expect(pf.rows[0]!.lossUsd).toBeGreaterThan(5);
  });
});

describe("the CSV after a harvest", () => {
  it("lists each landed harvest once even when two runs carry it", () => {
    expect(exportRows([run(59, [coin()]), run(60, [coin()])], OWNER, { [MINT]: 6 })).toHaveLength(1);
  });
  it("leaves out a sent harvest that did not land, and lists it once it did", () => {
    const pending = coin({ code: "PENDING", tx: { signature: "LATE", status: "PENDING" } });
    expect(exportRows([run(58, [pending])], OWNER, { [MINT]: 6 })).toEqual([]);
    expect(exportRows([run(58, [pending])], OWNER, { [MINT]: 6 }, new Set(["LATE"]))).toHaveLength(1);
  });
});
