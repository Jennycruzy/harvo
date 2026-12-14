import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EXPORT_HEADER, exportRows } from "../agent/export.js";
import type { RunFile } from "../agent/record.js";

const run = (coins: unknown[]): RunFile => ({ n: 1, slot: "2026-12-14T10:00:00Z", owners: [{ owner: "O", settingsHash: "h", coins }] }) as unknown as RunFile;
const base = { mint: "M", symbol: "WIF", code: "HARVESTED", sentence: "", cg: [], tx: { signature: "SIG", status: "CONFIRMED" } };

describe("exportRows", () => {
  it("fills the lot columns for a real harvest", () => {
    const rows = exportRows([run([{ ...base, numbers: { units: 500, priceUsd: 0.5, avgCostUsd: 1, lossUsd: 250, amountRaw: "500000000" }, before: { ownerUnits: "800000000" }, after: { ownerUnits: "795000000" } }])], "O", { M: 6 });
    expect(rows[0]).toEqual(["2026-12-14T10:00:00Z", "WIF", "M", "500", "250", "500", "250", "495", "247.5", "2026-12-14", "SIG", ""]);
  });
  it("works out units from the raw amount and the token decimals, and the loss from basis and proceeds", () => {
    const rows = exportRows([run([{ ...base, numbers: { amountRaw: "4427266", priceUsd: 0.1, avgCostUsd: 0.2 } }])], "O", { M: 6 });
    expect(rows[0]!.slice(3, 7)).toEqual(["4.427266", "0.442727", "0.885453", "0.44"]);
  });
  it("a test harvest has units and proceeds, no loss, and says so", () => {
    const rows = exportRows([run([{ ...base, numbers: { amountRaw: "4427266", priceUsd: 0.1129, note: "test harvest, no loss booked", lossUsd: 0 } }])], "O", { M: 6 });
    expect(rows[0]!.slice(3, 7)).toEqual(["4.427266", "0.499838", "not recorded (test harvest)", "0"]);
    expect(rows[0]![11]).toBe("test harvest, no loss booked");
  });
  it("skips other owners and coins that were not harvested", () => {
    expect(exportRows([run([{ ...base, code: "NOTHING_TO_DO", numbers: {} }])], "O", {})).toEqual([]);
    expect(exportRows([run([{ ...base, numbers: { units: 1 } }])], "Someone", {})).toEqual([]);
  });
  it("has a plain header with one name per column", () => {
    expect(EXPORT_HEADER).toEqual(["date_utc", "coin", "mint", "units_sold", "proceeds_usd", "cost_basis_usd", "loss_usd", "units_bought_back", "new_basis_usd", "new_holding_period_start_utc", "transaction", "note"]);
    const row = exportRows([run([{ ...base, numbers: { units: 1, priceUsd: 1, avgCostUsd: 2, lossUsd: 1 } }])], "O", {})[0]!;
    expect(row).toHaveLength(EXPORT_HEADER.length);
  });
  it("run 59: one row with the lot, the new basis and the holding period start", () => {
    const f = JSON.parse(readFileSync(join(__dirname, "..", "web", "public", "replay", "latest.json"), "utf8")) as RunFile;
    const owner = f.owners[0]!.owner;
    const mint = f.owners[0]!.coins.find((c) => c.code === "HARVESTED")!.mint;
    const rows = exportRows([f], owner, { [mint]: 6 });
    expect(rows).toHaveLength(1);
    const [date, coin, , sold, proceeds, basis, loss, bought, newBasis, start, tx, note] = rows[0]!;
    expect(date).toBe("2026-12-14T19:30:02.857Z");
    expect(coin).toBe("real");
    expect(sold).toBe("3860.024983");
    expect(Number(proceeds)).toBeCloseTo(0.069294, 5);
    expect(Number(basis)).toBeCloseTo(5.598096, 4);
    expect(loss).toBe("5.53");
    expect(bought).toBe("3840.746691");
    expect(Number(newBasis)).toBeCloseTo(3840.746691 * 1.7951781394598855e-5, 6);
    expect(start).toBe("2026-12-14");
    expect(tx).toBe("2hEh34Pr1euBwcSiowvDccDDKuos6ufhUMy9Sz5vYiXQTg6hHnR5FiGeBsUPgQUZHMwY3jDyadseZ5mdvGYZkgF6");
    expect(note).toBe("");
  });
});
