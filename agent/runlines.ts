import type { RunFile } from "./record.js";

/** Outcomes that mean something happened or needs a look, so the run keeps its full card. */
const NOISY = new Set(["HARVESTED", "PENDING", "DROPPED", "FAILED_RPC", "REBUY_SCHEDULED", "REBUY_BLOCKED", "REBOUGHT", "WOULD_HARVEST", "REVOKED", "DELEGATE_REPLACED", "MISSED"]);

/** A run where the agent checked and sent nothing, with nothing to flag: it gets one line, not a card. A daily note keeps the card unless keepNote is false. */
export function isQuiet(run: RunFile, keepNote = true): boolean {
  if (run.alerts?.includes("MISSED") || (keepNote && run.note)) return false;
  const coins = run.owners.flatMap((o) => o.coins);
  if (coins.length === 0) return false;
  return coins.every((c) => !c.tx && !NOISY.has(c.code) && !c.code.startsWith("SIM_FAILED"));
}

/** "nothing to do" when every coin was simply not down enough, "nothing sent" when some coin was held back for another reason. */
export const quietWord = (runs: RunFile[]): "nothing to do" | "nothing sent" =>
  runs.every((r) => r.owners.every((o) => o.coins.every((c) => c.code === "NOTHING_TO_DO"))) ? "nothing to do" : "nothing sent";

/** "checked 4 coins, nothing to do", or "nothing sent" when some coin was held back for another reason. */
export function quietLine(run: RunFile): string {
  const n = run.owners.reduce((s, o) => s + o.coins.length, 0);
  return `checked ${n} ${n === 1 ? "coin" : "coins"}, ${quietWord([run])}`;
}

export type RunBlock = { kind: "run"; run: RunFile } | { kind: "quiet"; day: string; runs: RunFile[] };

/** Newest-first runs as full cards and runs of quiet checks, split at each card and at each UTC day.
 * Only the newest daily note keeps a card; an older one that sent nothing folds into its day, and its own page still shows the note. */
export function blocksOf(runs: RunFile[]): RunBlock[] {
  const out: RunBlock[] = [];
  let noteShown = false;
  for (const run of runs) {
    if (!isQuiet(run, !noteShown)) {
      if (run.note) noteShown = true;
      out.push({ kind: "run", run });
      continue;
    }
    const day = run.slot.slice(0, 10);
    const last = out[out.length - 1];
    if (last?.kind === "quiet" && last.day === day) last.runs.push(run);
    else out.push({ kind: "quiet", day, runs: [run] });
  }
  return out;
}

/** One older day folded into a line: every check of that day, and how many harvests landed in it. */
export interface DayLine { kind: "day"; day: string; checks: number; harvests: number }
export type ListBlock = RunBlock | DayLine;

const dayBefore = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * The runs list with a fixed length: the newest run's day and the day before show in full, and every older day becomes one line.
 * A run that harvested keeps its card whatever its age, after the line for its day. Newest first in and out.
 */
export function listBlocks(runs: RunFile[], keepDays = 2): ListBlock[] {
  if (runs.length === 0) return [];
  let from = runs[0]!.slot.slice(0, 10);
  for (let i = 1; i < keepDays; i++) from = dayBefore(from);
  const recent = runs.filter((r) => r.slot.slice(0, 10) >= from);
  const out: ListBlock[] = blocksOf(recent);
  const older = runs.filter((r) => r.slot.slice(0, 10) < from);
  const days: string[] = [];
  for (const r of older) {
    const d = r.slot.slice(0, 10);
    if (!days.includes(d)) days.push(d);
  }
  for (const day of days) {
    const of = older.filter((r) => r.slot.startsWith(day));
    const harvested = of.filter((r) => r.owners.some((o) => o.coins.some((c) => c.code === "HARVESTED")));
    const harvests = of.reduce((s, r) => s + r.owners.reduce((t, o) => t + o.coins.filter((c) => c.code === "HARVESTED").length, 0), 0);
    out.push({ kind: "day", day, checks: of.length, harvests });
    for (const run of harvested) out.push({ kind: "run", run });
  }
  return out;
}

/** "14 Dec: 48 checks, 2 harvests". */
export function dayLineText(d: DayLine): string {
  const label = new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const word = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
  return `${label}: ${word(d.checks, "check")}, ${word(d.harvests, "harvest")}`;
}
