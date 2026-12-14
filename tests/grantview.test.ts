import { describe, expect, it } from "vitest";
import { grantView } from "../agent/grantview.js";
import type { OwnerFile } from "../agent/owners.js";

const file: OwnerFile = {
  hash: "h".repeat(64),
  grantSig: "SIG",
  settings: {
    owner: "Owner", thresholdPct: 10, minLossUsd: 1, maxCostPct: 1, country: "UK",
    coins: [
      { mint: "MintOne", symbol: "WIF", decimals: 6, ata: "AtaOne", budget: "2500000", pack: "wait31" },
      { mint: "MintTwo", symbol: "BONK", decimals: 5, ata: "AtaTwo", budget: "100000", pack: "twin", twinMint: "TwinTwo", twinDecimals: 6 },
      { mint: "MintThree", symbol: "REAL", decimals: 6, ata: "AtaThree", budget: "1000000", pack: "same" },
    ],
  },
};

describe("grant view", () => {
  const v = grantView(file);
  it("shows the rules and the signature", () => {
    expect(v).toMatchObject({ owner: "Owner", thresholdPct: 10, minLossUsd: 1, maxCostPct: 1, country: "UK", grantSig: "SIG" });
  });
  it("turns each budget into coin units and names the pack", () => {
    expect(v.rows.map((r) => [r.symbol, r.budgetUnits, r.packLabel])).toEqual([
      ["WIF", 2.5, "Sell now, buy back after 31 days"],
      ["BONK", 1, "Buy back a similar coin"],
      ["REAL", 1, "Sell and buy the same coin back at once"],
    ]);
  });
  it("carries the similar-coin pick", () => {
    expect(v.rows[1]!.twinMint).toBe("TwinTwo");
    expect(v.rows[0]!.twinMint).toBeNull();
  });
});

describe("budgetState", () => {
  const agent = "AgentKey";
  it("reads no delegate as used up, which is what the token program leaves after the whole budget is sold", async () => {
    const { budgetState } = await import("../agent/grantview.js");
    expect(budgetState({ delegate: null, delegatedAmount: 0n, balance: 5n }, agent, 6)).toEqual({ kind: "used_up" });
    expect(budgetState({ delegate: agent, delegatedAmount: 0n, balance: 5n }, agent, 6)).toEqual({ kind: "used_up" });
  });
  it("reads what is left in coin units while the agent holds the permission", async () => {
    const { budgetState } = await import("../agent/grantview.js");
    expect(budgetState({ delegate: agent, delegatedAmount: 2_500_000n, balance: 9n }, agent, 6)).toEqual({ kind: "active", leftUnits: 2.5 });
  });
  it("says so when another app holds the permission", async () => {
    const { budgetState } = await import("../agent/grantview.js");
    expect(budgetState({ delegate: "Other", delegatedAmount: 10n, balance: 9n }, agent, 6)).toEqual({ kind: "replaced" });
  });
  it("puts the chain state on each row of the grant view", async () => {
    const { grantView } = await import("../agent/grantview.js");
    const f = { hash: "h", grantSig: "s", settings: { owner: "O", thresholdPct: 10, minLossUsd: 1, maxCostPct: 1, country: "US", coins: [{ mint: "MintA", symbol: "REAL", decimals: 6, ata: "a", budget: "3860024983", pack: "same" }] } } as never;
    expect(grantView(f, { MintA: { kind: "used_up" } }).rows[0]!.budget).toEqual({ kind: "used_up" });
    expect(grantView(f).rows[0]!.budget).toBeNull();
  });
});
