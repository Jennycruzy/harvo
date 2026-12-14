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
