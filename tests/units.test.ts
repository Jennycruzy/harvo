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

import { dollarFigure } from "../agent/units.js";
import { reasonFacts, templateReason } from "../agent/reason.js";

describe("dollar amounts have thousands commas", () => {
  it("dollarFigure groups thousands and keeps small prices readable", () => {
    expect(dollarFigure(7129.78563)).toBe("7,129.79");
    expect(dollarFigure(173518.0554)).toBe("173,518.06");
    expect(dollarFigure(1.7951781394598855e-5)).toBe("0.00001795");
    expect(dollarFigure(0)).toBe("0.00");
  });
  it("the facts given to the model and the template reason both use them", () => {
    const c = { symbol: "Bonk", code: "WOULD_HARVEST", sentence: "x", numbers: { lossUsd: 7129.78563, priceUsd: 1.7e-6, avgCostUsd: 1.6459849e-5, poolReserveUsd: 173518.0554, lossPct: 89.15 }, quote: undefined, checks: [] } as never;
    const facts = reasonFacts(c).map((f) => f.text).join(" ");
    expect(facts).toContain("$7,129.79");
    expect(facts).not.toMatch(/\$\d{4,}\.\d\d/);
    expect(templateReason(c, []).text).toContain("$7,129.79");
  });
});

describe("unitsCompact", () => {
  it("writes big amounts short and leaves small ones alone", async () => {
    const { unitsCompact } = await import("../agent/units.js");
    expect(unitsCompact(483326497.84)).toBe("483.3M");
    expect(unitsCompact(1139951171.04)).toBe("1.14B");
    expect(unitsCompact(1137708941.31)).toBe("1.14B");
    expect(unitsCompact(12_500_000_000_000)).toBe("12.5T");
    expect(unitsCompact(250_000)).toBe("250K");
    expect(unitsCompact(99_999.5)).toBe("99,999.5");
    expect(unitsCompact(3860.024983)).toBe("3,860.02");
    expect(unitsCompact(0.000123456)).toBe("0.0001235");
    expect(unitsCompact(NaN)).toBe("unknown");
  });
});

describe("small prices keep four significant digits", () => {
  it("a 7.9% fall on a tiny price is still a change", () => {
    expect(dollarFigure(0.000002)).toBe("0.000002000");
    expect(dollarFigure(0.000001842)).toBe("0.000001842");
    expect(dollarFigure(0.000002)).not.toBe(dollarFigure(0.000001842));
    expect(dollarFigure(0.0693)).toBe("0.06930");
  });
});
