import { describe, expect, it } from "vitest";
import { runKind } from "../agent/runkind.js";

describe("run kind", () => {
  it("calls runs 1 to 8 setup day", () => {
    for (const n of [1, 5, 8]) expect(runKind(n)).toEqual({ kind: "setup", label: "Setup day: started by hand while testing" });
  });
  it("calls run 9 on, every 30 minutes on its own", () => {
    for (const n of [9, 10, 11, 500]) expect(runKind(n)).toEqual({ kind: "timed", label: "Every 30 minutes on its own" });
  });
});
