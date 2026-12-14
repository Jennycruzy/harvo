import { describe, expect, it } from "vitest";
import { fixed, pctText } from "../agent/pct.js";
import { templateReason } from "../agent/reason.js";

describe("percent text", () => {
  it("never writes a minus in front of zero", () => {
    expect(pctText(-0.0001)).toBe("0.00%");
    expect(pctText(-0)).toBe("0.00%");
    expect(fixed(-0.004)).toBe("0.00");
    expect(pctText(-0.004, 1)).toBe("0.0%");
  });
  it("keeps real values and real negatives", () => {
    expect(pctText(0.501089)).toBe("0.50%");
    expect(pctText(-1.239)).toBe("-1.24%");
    expect(pctText(98.7622, 1)).toBe("98.8%");
  });
  it("the written reason says 0.00% for a gap that rounds to zero", () => {
    const r = templateReason({ symbol: "X", code: "HARVESTED", sentence: "s", numbers: {}, quote: { gapPct: -0.0001, costPct: -0.0004 } as never });
    expect(r.text).toContain("0.00% away");
    expect(r.text).not.toContain("-0.00");
  });
});
