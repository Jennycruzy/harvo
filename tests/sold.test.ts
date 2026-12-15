import { describe, expect, it } from "vitest";
import { soldMoney, soldSentence, valueSold } from "../agent/sold.js";
import { TEST_HARVEST_NOTE } from "../agent/decide.js";

const run59 = { symbol: "real", code: "HARVESTED", numbers: { units: 3860.024983, lossUsd: 5.528802, valueUsd: 0.069294 } } as never;

describe("soldSentence", () => {
  it("shows the value sold next to the loss booked, as in run 59", () => {
    expect(soldSentence(run59)).toBe("Sold 3,860.02 real worth $0.07, loss booked $5.53 against cost, and bought it back in the same transaction");
    expect(valueSold(run59)).toBeCloseTo(0.069294, 6);
  });
  it("leaves out the worth when the run does not carry it", () => {
    expect(soldSentence({ symbol: "real", code: "HARVESTED", numbers: { units: 5, lossUsd: 2 } } as never)).toBe("Sold 5 real, loss booked $2.00 against cost, and bought it back in the same transaction");
  });
  it("keeps the test harvest line", () => {
    expect(soldSentence({ symbol: "WIF", code: "HARVESTED", numbers: { note: TEST_HARVEST_NOTE, units: 4.4 } } as never)).toMatch(/^Test harvest/);
  });
});

describe("soldMoney", () => {
  it("uses four places under a cent and groups thousands", () => {
    expect(soldMoney(0.0043)).toBe("$0.0043");
    expect(soldMoney(7116.74)).toBe("$7,116.74");
  });
});
