import { describe, expect, it } from "vitest";
import { replaceStats, statsBlock, STATS_END, STATS_START } from "../agent/readmestats.js";

const s = { slotsRun: 90, harvests: 4, testHarvests: 1, receipts: 91, runs: 91, missed: 0, lossBookedUsd: 5.7222, firstSlot: "a", lastSlot: "b" };

describe("statsBlock", () => {
  const b = statsBlock(s, new Date("2026-12-15T12:00:00Z"));
  it("puts the numbers from stats in the table", () => {
    expect(b).toContain("on 15 Dec 2026 (12:00 UTC)");
    expect(b).toContain("| Slots run | 90 |");
    expect(b).toContain("| Harvests | 4 harvests that booked a loss, plus 1 setup-day test (no loss booked) |");
    expect(b).toContain("| Receipts | 91 of 91 runs anchored on chain");
    expect(b).toContain("| Loss booked | $5.72 |");
  });
  it("links the live count", () => {
    expect(b).toContain("(https://useharvo.vercel.app/app/runs)");
  });
  it("uses the singular for one harvest", () => {
    expect(statsBlock({ ...s, harvests: 1, testHarvests: 0 }, new Date())).toContain("| Harvests | 1 harvest that booked a loss |");
  });
});

describe("replaceStats", () => {
  const readme = `before\n${STATS_START}\nold\n${STATS_END}\nafter | table row |`;
  it("changes only what is between the markers", () => {
    const out = replaceStats(readme, `${STATS_START}\nnew\n${STATS_END}`);
    expect(out).toBe(`before\n${STATS_START}\nnew\n${STATS_END}\nafter | table row |`);
  });
  it("refuses a README without the markers", () => {
    expect(() => replaceStats("nothing here", "x")).toThrow(/needs/);
  });
});
