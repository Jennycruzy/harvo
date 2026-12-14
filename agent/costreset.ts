import { isHarvestTx } from "./landed.js";
import type { CoinRecord, RunFile } from "./record.js";

/** A harvest that landed, with the numbers the cost reset needs. Units are whole coins, not base units. */
export interface LandedHarvest {
  run: number;
  slot: string;
  tx: string;
  /** Average cost the agent used for this harvest, when the record has it. */
  avgBefore: number | null;
  unitsBefore: number;
  soldUnits: number;
  rebuyUnits: number;
  rebuyPriceUsd: number;
}

/** What a harvest did to the cost of the coins the owner still holds. */
export interface CostReset {
  avgCostUsd: number;
  run: number;
  slot: string;
  tx: string;
}

/** Looks up the reset for one coin of the owner this was built for. */
export type ResetLookup = (mint: string, decimals: number, currentAvgUsd: number | null) => CostReset | null;

const raw = (v: unknown): bigint | null => {
  try {
    return v === undefined || v === null || v === "" ? null : BigInt(String(v));
  } catch {
    return null;
  }
};

function landedFrom(run: RunFile, c: CoinRecord, decimals: number): LandedHarvest | null {
  const sold = raw(c.numbers.amountRaw);
  const before = raw(c.before?.ownerUnits);
  if (sold === null || sold === 0n || before === null) return null;
  const after = raw(c.after?.ownerUnits);
  let rebuy: bigint | null = after !== null ? after - (before - sold) : null;
  if ((rebuy === null || rebuy < 0n) && c.quote?.leg2) rebuy = raw(c.quote.leg2.out);
  const price = Number(c.numbers.priceUsd);
  if (rebuy === null || rebuy < 0n || !(price > 0) || !c.tx) return null;
  const scale = 10 ** decimals;
  const avg = Number(c.numbers.avgCostUsd);
  return { run: run.n, slot: run.slot, tx: c.tx.signature, avgBefore: avg > 0 ? avg : null, unitsBefore: Number(before) / scale, soldUnits: Number(sold) / scale, rebuyUnits: Number(rebuy) / scale, rebuyPriceUsd: price };
}

/**
 * Harvests of one owner and coin that landed, oldest first. A harvest the agent saw confirmed counts;
 * one that was only sent counts when the chain shows it. A dropped one never does.
 */
export function landedHarvests(runs: RunFile[], owner: string, mint: string, decimals: number, landedPending: ReadonlySet<string> = new Set()): LandedHarvest[] {
  const out: LandedHarvest[] = [];
  const seen = new Set<string>();
  for (const run of [...runs].sort((a, b) => a.n - b.n))
    for (const o of run.owners)
      if (o.owner === owner)
        for (const c of o.coins) {
          if (c.mint !== mint || !isHarvestTx(c) || !c.tx) continue;
          if (c.code === "PENDING" && !landedPending.has(c.tx.signature)) continue;
          if (seen.has(c.tx.signature)) continue;
          const h = landedFrom(run, c, decimals);
          if (h) {
            seen.add(c.tx.signature);
            out.push(h);
          }
        }
  return out;
}

/**
 * Cost of the coins held after one harvest: the units that were not sold keep the old average,
 * the rebought units cost the harvest price, and the two are weighted by units.
 */
export function weightedCost(h: LandedHarvest, oldAvgUsd: number): number | null {
  const kept = Math.max(0, h.unitsBefore - h.soldUnits);
  const units = kept + h.rebuyUnits;
  if (!(units > 0)) return null;
  return (kept * oldAvgUsd + h.rebuyUnits * h.rebuyPriceUsd) / units;
}

/**
 * The cost to use from now on, or null when no harvest landed. Harvests are walked oldest first; each
 * uses the average the agent recorded for it, or else the result of the one before, or else the
 * current average. The last result stands.
 */
export function costAfterHarvests(harvests: LandedHarvest[], currentAvgUsd: number | null): CostReset | null {
  let avg: number | null = null;
  let last: LandedHarvest | null = null;
  for (const h of harvests) {
    const old = h.avgBefore ?? avg ?? currentAvgUsd;
    if (old === null) continue;
    const next = weightedCost(h, old);
    if (next === null) continue;
    avg = next;
    last = h;
  }
  return avg !== null && last ? { avgCostUsd: avg, run: last.run, slot: last.slot, tx: last.tx } : null;
}

/** A lookup for one owner, over the runs that hold harvests. */
export function resetLookup(runs: RunFile[], owner: string, landedPending: ReadonlySet<string> = new Set()): ResetLookup {
  return (mint, decimals, currentAvgUsd) => costAfterHarvests(landedHarvests(runs, owner, mint, decimals, landedPending), currentAvgUsd);
}

/** "Cost reset by the Harvo harvest in run 59 on 14 Dec 2026". */
export function resetText(r: { run: number; slot: string }): string {
  const day = new Date(r.slot).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `Cost reset by the Harvo harvest in run ${r.run} on ${day}`;
}
