import { describe, expect, it } from "vitest";
import { phoneSlots } from "../agent/daystrip.js";

const day = (harvestAt: number[], n = 48) => Array.from({ length: n }, (_, i) => harvestAt.includes(i));

describe("phoneSlots", () => {
  it("shows 24 slots", () => expect(phoneSlots(day([])).size).toBe(24));
  it("with no harvest it is the newest 24", () => expect([...phoneSlots(day([]))].sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, i) => 24 + i)));
  it("keeps a harvest older than the newest 24, and still shows 24", () => {
    const s = phoneSlots(day([3, 10, 30]));
    expect(s.has(3)).toBe(true);
    expect(s.has(10)).toBe(true);
    expect(s.has(47)).toBe(true);
    expect(s.size).toBe(24);
  });
  it("shows every harvest of the day when there are only a few", () => {
    const h = [0, 5, 20, 41];
    for (const i of h) expect(phoneSlots(day(h)).has(i)).toBe(true);
  });
  it("while the day is filling it is the first 24 slots", () => {
    expect([...phoneSlots(day([2], 10))]).toEqual(Array.from({ length: 24 }, (_, i) => i));
  });
});
