import type { ChainSeen } from "./landed.js";
import type { IndexEntry, MemoRepair, RunFile } from "./record.js";

/** Where a run's receipt is: its own memo, a memo a later run posted again, or nowhere. */
export interface Receipt {
  kind: "own" | "repair" | "none";
  sig: string | null;
  /** The run that posted it again, for a repair. */
  by?: number;
}

type Repairs = Map<number, MemoRepair & { by: number }>;

/** Every repair memo in the runs, by the run number it repairs. */
export function repairsIn(runs: RunFile[]): Repairs {
  const out: Repairs = new Map();
  for (const f of runs) for (const r of f.memoRepairs ?? []) out.set(r.n, { ...r, by: f.n });
  return out;
}

const gone = (s: ChainSeen | undefined): boolean => s === "missing" || s === "failed";

/**
 * The receipt to show for a run. Its own memo counts unless the chain says it is not there; then a
 * repair that carries the same hash counts, unless the chain says that is not there either.
 */
export function receiptOf(f: Pick<RunFile, "n" | "hash" | "memoSig">, repairs: Repairs, seen: Record<string, ChainSeen> = {}): Receipt {
  if (f.memoSig && !gone(seen[f.memoSig])) return { kind: "own", sig: f.memoSig };
  const fix = repairs.get(f.n);
  if (fix && fix.hash === f.hash && !gone(seen[fix.sig])) return { kind: "repair", sig: fix.sig, by: fix.by };
  return { kind: "none", sig: null };
}

/** Receipts of all runs, by run number. */
export function receiptsOf(runs: RunFile[], seen: Record<string, ChainSeen> = {}): Map<number, Receipt> {
  const repairs = repairsIn(runs);
  return new Map(runs.map((f) => [f.n, receiptOf(f, repairs, seen)]));
}

/** Every signature whose answer the chain is asked for: all memos and all repairs. */
export const receiptSigs = (runs: RunFile[]): string[] => [
  ...new Set(runs.flatMap((f) => [...(f.memoSig ? [f.memoSig] : []), ...(f.memoRepairs ?? []).map((r) => r.sig)])),
];

/** Harvests that booked a loss, and test harvests that did not, from index entries. */
export function harvestCounts(entries: Array<Pick<IndexEntry, "harvested" | "lossUsd"> & { tests?: number }>): { real: number; tests: number } {
  let real = 0;
  let tests = 0;
  for (const e of entries) {
    const t = e.tests ?? (e.lossUsd === 0 ? e.harvested : 0);
    tests += t;
    real += e.harvested - t;
  }
  return { real, tests };
}

/** "2 harvests" style text for the counter: the real ones, with the test noted apart. */
export const testNote = (tests: number): string | null => (tests > 0 ? `plus ${tests} setup-day ${tests === 1 ? "test" : "tests"}` : null);

/**
 * Every counter of the landing and runs pages, worked out from one index and the run files read with it.
 * A run counts when its file was read, or when the index carries its receipt, so "receipts" can never be more than "runs".
 */
export function counters(
  index: Array<Pick<IndexEntry, "n" | "harvested" | "lossUsd"> & { tests?: number; memoSig?: string | null }>,
  runs: RunFile[],
  receipts: Map<number, Receipt>,
): { runs: number; anchored: number; harvests: number; tests: number } {
  const have = new Set(runs.map((r) => r.n));
  const entries = index.filter((e) => have.has(e.n) || e.memoSig);
  const h = harvestCounts(entries);
  const anchored = entries.filter((e) => (have.has(e.n) ? (receipts.get(e.n)?.kind ?? "none") !== "none" : true)).length;
  return { runs: entries.length, anchored, harvests: h.real, tests: h.tests };
}
