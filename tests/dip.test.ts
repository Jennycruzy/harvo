import { describe, expect, it } from "vitest";
import { dipWindow, type Candle } from "../agent/dip.js";

const NOW = new Date("2026-12-14T12:00:00Z");
const t = (h: number) => Math.floor(NOW.getTime() / 1000) - h * 3600;
// [time, open, high, low, close, volume]
const c = (hoursAgo: number, high: number, low: number): Candle => [t(hoursAgo), low, high, low, high, 1];

describe("dip window", () => {
  it("finds the biggest fall from a high to a later low in the last 24 hours", () => {
    const r = dipWindow([c(20, 10, 9.9), c(18, 10.5, 10), c(15, 10, 9), c(10, 9.5, 8.4), c(5, 9, 8.8)], NOW);
    expect(r.drop?.highUsd).toBe(10.5);
    expect(r.drop?.lowUsd).toBe(8.4);
    expect(r.drop?.pct).toBeCloseTo(20, 5);
    expect(r.drop?.minutes).toBe(8 * 60);
  });
  it("ignores a low that came before the high", () => {
    const r = dipWindow([c(20, 5, 4), c(10, 9, 8)], NOW);
    expect(r.drop).toBeNull();
  });
  it("leaves out candles older than 24 hours from the fall", () => {
    const r = dipWindow([c(30, 100, 99), c(23, 10, 9.5), c(22, 10, 9.9)], NOW);
    expect(r.drop?.highUsd).toBe(10);
  });
  it("takes the median daily range from whole days only", () => {
    const list: Candle[] = [];
    for (let d = 1; d <= 3; d++) for (let h = 0; h < 24; h++) list.push([Math.floor(Date.parse(`2026-12-${String(13 - d).padStart(2, "0")}T00:00:00Z`) / 1000) + h * 3600, 1, h === 0 ? 1 + d / 10 : 1, h === 1 ? 1 : 1, 1, 1]);
    const r = dipWindow(list, NOW);
    expect(r.days).toBe(3);
    expect(r.medianDailyRangePct).toBeCloseTo(20, 5);
  });
  it("has no numbers when there are no candles", () => {
    expect(dipWindow([], NOW)).toMatchObject({ hours: 0, drop: null, medianDailyRangePct: null });
  });
});
