import { describe, expect, it } from "vitest";
import { lossTotalText, nextCheck } from "../agent/nextcheck.js";

describe("next check", () => {
  it("is the next half hour mark in UTC", () => {
    expect(nextCheck(new Date("2026-12-14T10:07:00Z"))).toBe("10:30");
    expect(nextCheck(new Date("2026-12-14T10:30:00Z"))).toBe("11:00");
    expect(nextCheck(new Date("2026-12-14T23:45:00Z"))).toBe("00:00");
  });
});

describe("loss total", () => {
  it("says no loss booked yet, with the next check, while the total is 0", () => {
    expect(lossTotalText(0, new Date("2026-12-14T10:07:00Z"))).toEqual({ value: "None yet", note: "No loss booked yet — next check 10:30 UTC" });
  });
  it("shows the amount once there is one", () => {
    expect(lossTotalText(9.45)).toEqual({ value: "$9.45", note: null });
  });
});
