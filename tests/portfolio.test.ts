import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { portfolio } from "../agent/portfolio.js";
import { belowCostSentence } from "../agent/belowcost.js";

const OWNER = Keypair.generate().publicKey.toBase58();
const mint = (_n: number) => Keypair.generate().publicKey.toBase58();

function fakes(coins: Array<{ addr: string; symbol: string; units: number; price: number; cost: number }>) {
  const cg = {
    walletBalances: async () => ({ json: { data: { attributes: { balances: coins.map((c) => ({
      token_type: "spl", address: c.addr, symbol: c.symbol, name: c.symbol, decimals: 6, balance_raw: String(Math.round(c.units * 1e6)),
      price_usd: String(c.price), value_usd: String(c.units * c.price),
    })) } } } }),
    walletPnl: async () => ({ json: { data: { attributes: { token_stats: coins.map((c) => ({ address: c.addr, average_buy_price_usd: String(c.cost) })) } } } }),
    tokenInfo: async () => ({ json: {} }),
    tokenPools: async () => ({ json: {} }),
    refs: [],
  };
  return cg as never;
}

describe("portfolio list", () => {
  const conn = { getAccountInfo: async () => null } as never;
  it("lists a coin worth $0.03 that lost $9.57, and sorts by loss", async () => {
    const a = mint(1), b = mint(2), c = mint(3);
    const pf = await portfolio(conn, fakes([
      { addr: a, symbol: "SMALL", units: 1, price: 0.03, cost: 1.5 },
      { addr: b, symbol: "BWED", units: 1, price: 0.03, cost: 9.6 },
      { addr: c, symbol: "BIG", units: 1, price: 100, cost: 120 },
    ]), OWNER);
    expect(pf.rows.map((r) => r.symbol)).toEqual(["BIG", "BWED", "SMALL"]);
    expect(pf.rows.find((r) => r.symbol === "BWED")!.valueUsd).toBeCloseTo(0.03, 6);
  });
  it("leaves out a coin whose loss is under $1, even when it is worth a lot more", async () => {
    const pf = await portfolio(conn, fakes([
      { addr: mint(4), symbol: "TINY", units: 1, price: 0.03, cost: 0.5 },
      { addr: mint(5), symbol: "DUST", units: 0.001, price: 0.01, cost: 0.02 },
    ]), OWNER);
    expect(pf.rows).toEqual([]);
  });
});

describe("the line above the list", () => {
  const money = (n: number) => `$${n}`;
  it("lists the count and the total when some coin is listed", () => {
    expect(belowCostSentence({ belowCostCount: 2, belowCostAll: 3, totalLossUsd: 18.5 }, money)).toBe("2 coins below cost, $18.5 down in total.");
  });
  it("does not say nothing is below cost when coins are below it by less than the minimum", () => {
    expect(belowCostSentence({ belowCostCount: 0, belowCostAll: 3, totalLossUsd: 0 }, money)).toBe("3 coins are below your average cost, but none is down by $1 or more, so they are not listed.");
    expect(belowCostSentence({ belowCostCount: 0, belowCostAll: 1, totalLossUsd: 0 }, money)).toBe("1 coin is below your average cost, but it is not down by $1 or more, so it is not listed.");
  });
  it("says none are below cost only when none is", () => {
    expect(belowCostSentence({ belowCostCount: 0, belowCostAll: 0, totalLossUsd: 0 }, money)).toBe("None of the coins in this wallet are below your average cost.");
  });
  it("counts a coin below cost by less than the minimum in belowCostAll but does not list it", async () => {
    const pf = await portfolio({ getAccountInfo: async () => null } as never, fakes([{ addr: mint(9), symbol: "TINY", units: 1, price: 0.03, cost: 0.5 }]), OWNER);
    expect([pf.rows.length, pf.belowCostCount, pf.belowCostAll]).toEqual([0, 0, 1]);
  });
});
