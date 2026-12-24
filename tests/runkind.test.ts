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

describe("the timer note", () => {
  it("says the same thing everywhere: runs 1 to 8 by hand, the timer from run 9", async () => {
    const { TIMER_NOTE } = await import("../agent/runkind.js");
    expect(TIMER_NOTE).toBe("Runs 1 to 8 were started by hand while the agent was being set up. From run 9 on, a timer runs the agent every 30 minutes on its own. A new permission also starts a run right away.");
    expect(TIMER_NOTE).not.toMatch(/run 2/);
  });
});
