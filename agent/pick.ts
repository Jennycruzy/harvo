import type { IndexEntry } from "./record.js";

type Entry = Pick<IndexEntry, "n" | "slot" | "harvested" | "memoSig" | "codes" | "missed">;

/** A missing receipt is posted again by one of the next runs, at most this many later. */
export const REPAIR_WINDOW = 20;

/** The run sent a harvest, landed or still waiting. */
export const sentHarvest = (e: Pick<Entry, "harvested" | "codes">): boolean => e.harvested > 0 || Boolean(e.codes.HARVESTED || e.codes.PENDING);

/** Whether a run belongs under a filter of the runs page, from its index entry alone. */
export function entryMatches(e: Entry, f: string): boolean {
  const has = (...codes: string[]) => codes.some((c) => (e.codes[c] ?? 0) > 0);
  if (f === "harvested") return has("HARVESTED");
  if (f === "missed") return e.missed;
  if (f === "failed") return has("FAILED_RPC", "DROPPED", "SIM_FAILED");
  if (f === "skipped") return !e.missed && Object.keys(e.codes).length > 0 && !has("HARVESTED");
  return true;
}

/**
 * The run files the counters need, however long the record grows: the newest ones, every run that sent a harvest, and
 * around each run without a receipt the later runs that may have posted it again. The index answers for all the others.
 */
export function snapshotEntries<T extends Entry>(index: T[], newest: number): T[] {
  const want = new Set<number>();
  index.forEach((e, i) => {
    if (i >= index.length - newest || sentHarvest(e)) want.add(i);
    if (!e.memoSig) for (let k = i; k <= Math.min(i + REPAIR_WINDOW, index.length - 1); k++) want.add(k);
  });
  return index.filter((_, i) => want.has(i));
}

const day = (e: Pick<Entry, "slot">): string => e.slot.slice(0, 10);

/** The run files the list draws in full: the newest days, the one run before them for comparison, and every older harvest. Newest first in and out. */
export function listEntries<T extends Entry>(newestFirst: T[], keepDays = 2): T[] {
  if (!newestFirst.length) return [];
  const from = new Date(Date.parse(`${day(newestFirst[0]!)}T00:00:00Z`) - (keepDays - 1) * 86_400_000).toISOString().slice(0, 10);
  const before = newestFirst.findIndex((e) => day(e) < from);
  return newestFirst.filter((e, i) => day(e) >= from || i === before || sentHarvest(e));
}
