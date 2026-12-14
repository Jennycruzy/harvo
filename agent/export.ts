import { isTestHarvest } from "./decide.js";
import type { RunFile } from "./record.js";

export const EXPORT_HEADER = ["date", "coin", "mint", "units_sold", "proceeds_usd", "average_cost_usd", "loss_usd", "transaction", "note"];

const num = (v: unknown): number | null => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const fmt = (n: number | null, dp = 6): string => (n === null ? "" : String(Number(n.toFixed(dp))));

/**
 * One row per landed harvest, listed once however many runs mention it. Units come from the run's own numbers, or from the raw amount and the token's
 * decimals; proceeds are units at the CoinGecko price used in the run. A test harvest books no loss and says so.
 */
export function exportRows(runs: RunFile[], owner: string, decimals: Record<string, number>, landedPending: ReadonlySet<string> = new Set()): string[][] {
  const rows: string[][] = [];
  const listed = new Set<string>();
  for (const run of runs)
    for (const o of run.owners)
      if (!owner || o.owner === owner)
        for (const c of o.coins) {
          if (!c.tx || listed.has(c.tx.signature)) continue;
          if (c.code !== "HARVESTED" && !(c.code === "PENDING" && landedPending.has(c.tx.signature))) continue;
          listed.add(c.tx.signature);
          const test = isTestHarvest(c);
          const dec = decimals[c.mint];
          const units = num(c.numbers.units) ?? (c.numbers.amountRaw !== undefined && dec !== undefined ? Number(c.numbers.amountRaw) / 10 ** dec : null);
          const price = num(c.numbers.priceUsd);
          const proceeds = num(c.numbers.valueUsd) ?? (units !== null && price !== null ? units * price : null);
          const avg = num(c.numbers.avgCostUsd);
          const loss = test ? 0 : num(c.numbers.lossUsd) ?? (units !== null && avg !== null && price !== null ? units * (avg - price) : null);
          rows.push([
            run.slot, c.symbol, c.mint, fmt(units), fmt(proceeds), avg === null ? (test ? "not recorded (test harvest)" : "") : fmt(avg), fmt(loss, 2), c.tx.signature,
            test ? "test harvest, no loss booked" : "",
          ]);
        }
  return rows;
}
