import { describe, expect, it } from "vitest";
import { exportRows } from "../agent/export.js";
import type { RunFile } from "../agent/record.js";

const run = (coins: unknown[]): RunFile => ({ n: 1, slot: "2026-12-14T10:00:00Z", owners: [{ owner: "O", settingsHash: "h", coins }] }) as unknown as RunFile;
const base = { mint: "M", symbol: "WIF", code: "HARVESTED", sentence: "", cg: [], tx: { signature: "SIG", status: "CONFIRMED" } };

describe("exportRows", () => {
  it("fills units, proceeds, average cost and loss for a real harvest", () => {
    const rows = exportRows([run([{ ...base, numbers: { units: 500, priceUsd: 0.5, avgCostUsd: 1, lossUsd: 250 } }])], "O", {});
    expect(rows[0]).toEqual(["2026-12-14T10:00:00Z", "WIF", "M", "500", "250", "1", "250", "SIG", ""]);
  });
  it("works out units from the raw amount and the token decimals, and the loss from cost and price", () => {
    const rows = exportRows([run([{ ...base, numbers: { amountRaw: "4427266", priceUsd: 0.1, avgCostUsd: 0.2 } }])], "O", { M: 6 });
    expect(rows[0]!.slice(3, 7)).toEqual(["4.427266", "0.442727", "0.2", "0.44"]);
  });
  it("a test harvest has units and proceeds, no loss, and says so", () => {
    const rows = exportRows([run([{ ...base, numbers: { amountRaw: "4427266", priceUsd: 0.1129, note: "test harvest, no loss booked", lossUsd: 0 } }])], "O", { M: 6 });
    expect(rows[0]!.slice(3, 9)).toEqual(["4.427266", "0.499838", "not recorded (test harvest)", "0", "SIG", "test harvest, no loss booked"]);
  });
  it("skips other owners and coins that were not harvested", () => {
    expect(exportRows([run([{ ...base, code: "NOTHING_TO_DO", numbers: {} }])], "O", {})).toEqual([]);
    expect(exportRows([run([{ ...base, numbers: { units: 1 } }])], "Someone", {})).toEqual([]);
  });
});
