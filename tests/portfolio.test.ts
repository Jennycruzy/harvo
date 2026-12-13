import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { portfolio } from "../agent/portfolio.js";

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
