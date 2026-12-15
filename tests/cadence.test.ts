import { describe, expect, it } from "vitest";
import { WHY_EVERY_30 } from "../agent/cadence.js";

describe("WHY_EVERY_30", () => {
  it("is one sentence that says why, and that nothing is sent unless every check passes", () => {
    expect(WHY_EVERY_30).toMatch(/Prices move inside a day/);
    expect(WHY_EVERY_30).toMatch(/lower price before 31 Dec, which books a bigger loss/);
    expect(WHY_EVERY_30).toMatch(/nothing is sent unless every check passes\.$/);
    expect(WHY_EVERY_30.match(/\.(\s|$)/g)).toHaveLength(1);
  });
});
