import { describe, expect, it } from "vitest";
import { capText, phantomLine, signPreview } from "../agent/signpreview.js";

const coins = [
  { symbol: "WIF", mint: "MintWif", units: 1000, priceUsd: 1.2346 },
  { symbol: "BONK", mint: "MintBonk", units: 500_000, priceUsd: 0.00001 },
];

describe("signPreview", () => {
  it("caps each coin at the budget times the position and prices the cap", () => {
    const rows = signPreview(coins, 2);
    expect(rows[0]).toEqual({ symbol: "WIF", mint: "MintWif", capUnits: 2000, capUsd: 2469.2 });
    expect(rows[1]!.capUnits).toBe(1_000_000);
    expect(rows[1]!.capUsd).toBeCloseTo(10, 6);
  });
  it("writes the cap as units and dollars", () => {
    expect(capText(signPreview(coins, 1)[0]!)).toBe("1,000 WIF (about $1,234.60)");
  });
  it("writes the one line about Phantom's red warning, with the cap", () => {
    expect(phantomLine(signPreview(coins.slice(0, 1), 1))).toBe("Phantom shows a red warning for any spending permission; this one is capped at 1,000 WIF (about $1,234.60), and you can revoke it any time here.");
    expect(phantomLine(signPreview(coins, 1))).toContain("capped at 1,000 WIF (about $1,234.60) and 500,000 BONK (about $5.00),");
  });
});

describe("worstCaseText", () => {
  it("names the cap, what it is worth now, and the one-tap revoke, without alarm", async () => {
    const { worstCaseText } = await import("../agent/signpreview.js");
    expect(worstCaseText("WIF", 1000, 0.5)).toBe("Worst case if the agent key were stolen: at most 1,000 WIF (about $500.00 now), and you can revoke in one tap.");
    expect(worstCaseText("WIF", 1000, null)).toBe("Worst case if the agent key were stolen: at most 1,000 WIF, and you can revoke in one tap.");
    expect(worstCaseText("WIF", 1000, 0.5)).not.toMatch(/!|danger|warning|lose everything/i);
  });
});
