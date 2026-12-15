import { describe, expect, it } from "vitest";
import { chunks, mapLimit } from "../agent/pool.js";

describe("mapLimit", () => {
  it("keeps the order and never runs more than the limit at once", async () => {
    let live = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 4, 2, 3, 6, 7, 8], 3, async (n) => {
      live++;
      peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, n));
      live--;
      return n * 2;
    });
    expect(out).toEqual([10, 2, 8, 4, 6, 12, 14, 16]);
    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBeGreaterThan(1);
  });
  it("handles an empty list", async () => {
    expect(await mapLimit([], 8, async () => 1)).toEqual([]);
  });
});

describe("chunks", () => {
  it("splits into pieces of at most the size", () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([], 3)).toEqual([]);
  });
});
