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
