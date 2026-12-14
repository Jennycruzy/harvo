import { isTestHarvest } from "./decide.js";
import type { RunFile } from "./record.js";

export const EXPORT_HEADER = [
  "date_utc",
  "coin",
  "mint",
  "units_sold",
  "proceeds_usd",
  "cost_basis_usd",
  "loss_usd",
  "units_bought_back",
  "new_basis_usd",
  "new_holding_period_start_utc",
  "transaction",
  "note",
];

const num = (v: unknown): number | null => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const fmt = (n: number | null, dp = 6): string => (n === null ? "" : String(Number(n.toFixed(dp))));

const raw = (v: unknown): bigint | null => {
  try {
    return v === undefined || v === null || v === "" ? null : BigInt(String(v));
  } catch {
    return null;
  }
};

/**
 * One row per landed harvest, listed once however many runs mention it. Units come from the run's own numbers, or
 * from the raw amount and the token's decimals. Proceeds are the units sold at the harvest price, the cost basis is
 * those units at the average cost the agent used, and the units bought back are valued at the harvest price as the
 * new basis, with the holding period starting on the harvest date. A test harvest books no loss and says so.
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
          const sold = raw(c.numbers.amountRaw);
          const units = num(c.numbers.units) ?? (sold !== null && dec !== undefined ? Number(sold) / 10 ** dec : null);
          const price = num(c.numbers.priceUsd);
          const proceeds = units !== null && price !== null ? units * price : num(c.numbers.valueUsd);
          const avg = num(c.numbers.avgCostUsd);
          const basis = units !== null && avg !== null ? units * avg : null;
          const loss = test ? 0 : num(c.numbers.lossUsd) ?? (basis !== null && proceeds !== null ? basis - proceeds : null);
          const before = raw(c.before?.ownerUnits);
          const after = raw(c.after?.ownerUnits);
          let rebuyRaw = before !== null && after !== null && sold !== null ? after - (before - sold) : null;
          if ((rebuyRaw === null || rebuyRaw < 0n) && c.quote?.leg2) rebuyRaw = raw(c.quote.leg2.out);
          const bought = rebuyRaw !== null && rebuyRaw >= 0n && dec !== undefined ? Number(rebuyRaw) / 10 ** dec : null;
          const newBasis = bought !== null && price !== null ? bought * price : null;
          rows.push([
            run.slot, c.symbol, c.mint, fmt(units), fmt(proceeds), basis === null ? (test ? "not recorded (test harvest)" : "") : fmt(basis), fmt(loss, 2),
            fmt(bought), fmt(newBasis), run.slot.slice(0, 10), c.tx.signature, test ? "test harvest, no loss booked" : "",
          ]);
        }
  return rows;
}
