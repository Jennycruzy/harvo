import { describe, expect, it } from "vitest";
import { unitsShort } from "../agent/units.js";
import { plainCheck } from "../agent/checkwords.js";
import { soldSentence } from "../agent/sold.js";

describe("unitsShort", () => {
  it("shows at most two decimals from 1 up", () => {
    expect(unitsShort(3860.024983)).toBe("3,860.02");
    expect(unitsShort(3840.746691)).toBe("3,840.75");
    expect(unitsShort(1.004)).toBe("1");
    expect(unitsShort(485871752.07201)).toBe("485,871,752.07");
    expect(unitsShort(12)).toBe("12");
  });
  it("keeps four significant digits below 1", () => {
    expect(unitsShort(0.000123456)).toBe("0.0001235");
    expect(unitsShort(0.5)).toBe("0.5");
    expect(unitsShort(0.123456789)).toBe("0.1235");
    expect(unitsShort(0)).toBe("0");
  });
});

describe("amounts in words", () => {
  it("the sold sentence and the return check never show six decimals", () => {
    expect(soldSentence({ symbol: "real", code: "HARVESTED", numbers: { units: 3860.024983, lossUsd: 5.5, valueUsd: 0.07 } } as never)).toContain("Sold 3,860.02 real");
    const c = plainCheck("return", true, "owner balance 3860024983 -> 3840746691, needs at least 3821439000", 6, "real");
    expect(c.sentence).toContain("You hold 3,860.02 real before and 3,840.75 after.");
    expect(c.sentence).not.toMatch(/\d\.\d{3,}/);
  });
});
