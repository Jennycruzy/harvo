import { describe, expect, it } from "vitest";
import { displaySentence, sentenceFor } from "../agent/decide.js";
import { spentCoins, TOPUP_LINE, topUpPath, topUpRequest } from "../agent/topup.js";
import type { RunFile } from "../agent/record.js";

const run = { n: 5, owners: [{ owner: "O", settingsHash: "h", coins: [{ mint: "MintA", symbol: "AAA", code: "BUDGET_SPENT" }, { mint: "MintB", symbol: "BBB", code: "NOTHING_TO_DO" }] }, { owner: "Other", settingsHash: "h", coins: [{ mint: "MintC", symbol: "CCC", code: "BUDGET_SPENT" }] }] } as unknown as RunFile;

describe("top up", () => {
  it("says the same plain line everywhere, including for old records that stored the earlier wording", () => {
    expect(TOPUP_LINE).toBe("Harvest budget used up. Top up to keep harvesting.");
    expect(sentenceFor("BUDGET_SPENT")).toBe(TOPUP_LINE);
    expect(displaySentence({ code: "BUDGET_SPENT", sentence: "The harvest budget for this coin is used up. Top it up to continue.", numbers: {} })).toBe(TOPUP_LINE);
  });
  it("finds the coins of one owner whose budget ran out", () => {
    expect(spentCoins(run, "O")).toEqual([{ mint: "MintA", symbol: "AAA" }]);
    expect(spentCoins(run, "Nobody")).toEqual([]);
    expect(spentCoins(null, "O")).toEqual([]);
  });
  it("renews every watched coin at 1x with the same rules, so none is dropped", () => {
    const req = topUpRequest({ settings: { owner: "O", thresholdPct: 10, minLossUsd: 1, maxCostPct: 1, country: "US", coins: [{ mint: "MintA", symbol: "AAA", decimals: 6, ata: "a", budget: "5", pack: "same" }, { mint: "MintB", symbol: "BBB", decimals: 6, ata: "b", budget: "5", pack: "twin", twinMint: "T", twinDecimals: 9 }] } });
    expect(req.coins).toEqual([{ mint: "MintA", symbol: "AAA", multiple: 1, pack: "same" }, { mint: "MintB", symbol: "BBB", multiple: 1, pack: "twin", twinMint: "T", twinDecimals: 9 }]);
    expect([req.thresholdPct, req.minLossUsd, req.maxCostPct, req.country]).toEqual([10, 1, 1, "US"]);
  });
  it("the Blink link names all watched coins", () => {
    expect(topUpPath(["MintA", "MintB"])).toBe("/api/actions/topup?coins=MintA,MintB");
  });
});
