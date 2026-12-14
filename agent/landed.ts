import type { CoinRecord, RunFile } from "./record.js";

/** What the chain says about one signature. */
export type ChainSeen = "landed" | "failed" | "missing" | "unknown";
/** What a reader should be told about a recorded harvest. */
export type HarvestState = "landed" | "did_not_land" | "waiting";

/** A transaction that is not on chain after this long is gone: its blockhash has expired. */
export const LAND_GRACE_MS = 3 * 60_000;

export const DID_NOT_LAND = "Sent, did not land. Nothing was sold.";

/** True for a record that carries a sell transaction: a harvest, or one still waiting for its confirmation. */
export const isHarvestTx = (c: Pick<CoinRecord, "code" | "tx" | "numbers">): boolean =>
  Boolean(c.tx) && (c.code === "HARVESTED" || (c.code === "PENDING" && c.numbers.rebuyOf === undefined));

/**
 * Did this harvest land? A harvest the agent saw confirmed stays landed. One that was only sent is
 * decided by the chain, and only once the run is older than the grace period.
 */
export function harvestState(c: Pick<CoinRecord, "code" | "tx" | "numbers">, runSlot: string, seen: ChainSeen | undefined, now: Date): HarvestState | null {
  if (!isHarvestTx(c)) return null;
  if (seen === "landed") return "landed";
  if (seen === "failed") return "did_not_land";
  if (c.code === "HARVESTED" && c.tx?.status === "CONFIRMED") return "landed";
  const old = now.getTime() - Date.parse(runSlot) > LAND_GRACE_MS;
  return seen === "missing" && old ? "did_not_land" : "waiting";
}

/** Signatures whose answer the page needs from the chain: harvests that were only sent. */
export const sigsToCheck = (runs: RunFile[]): string[] => [
  ...new Set(runs.flatMap((r) => r.owners.flatMap((o) => o.coins.filter((c) => isHarvestTx(c) && c.code === "PENDING").map((c) => c.tx!.signature)))),
];

/** State of every harvest in the runs, keyed by signature. */
export function harvestStates(runs: RunFile[], seen: Map<string, ChainSeen> | Record<string, ChainSeen>, now: Date): Record<string, HarvestState> {
  const get = (s: string) => (seen instanceof Map ? seen.get(s) : seen[s]);
  const out: Record<string, HarvestState> = {};
  for (const r of runs)
    for (const o of r.owners)
      for (const c of o.coins) {
        const st = harvestState(c, r.slot, c.tx ? get(c.tx.signature) : undefined, now);
        if (st && c.tx) out[c.tx.signature] = st;
      }
  return out;
}

/** Plain sentence for a harvest that has not simply landed. */
export function landingSentence(state: HarvestState | null | undefined, fallback: string): string {
  if (state === "did_not_land") return DID_NOT_LAND;
  if (state === "landed") return "Sent, and it landed on chain.";
  return fallback;
}

export interface HarvestCheck {
  run: number;
  signature: string;
  symbol: string;
  /** What the record says it was: a confirmed harvest, or one only sent. */
  recorded: "HARVESTED" | "PENDING";
  seen: ChainSeen;
  /** A confirmed harvest that the chain does not show is a problem; a sent one that never landed is recorded honestly. */
  ok: boolean;
  line: string;
}

/** One verdict per harvest signature in the runs, from what the chain says. */
export function checkHarvests(runs: RunFile[], seen: Record<string, ChainSeen>): HarvestCheck[] {
  const out: HarvestCheck[] = [];
  for (const r of runs)
    for (const o of r.owners)
      for (const c of o.coins) {
        if (!isHarvestTx(c)) continue;
        const sig = c.tx!.signature;
        const s = seen[sig] ?? "unknown";
        const recorded = c.code as "HARVESTED" | "PENDING";
        const label = `Run ${r.n}: harvest of ${c.symbol} (${sig.slice(0, 8)}…)`;
        if (s === "landed") out.push({ run: r.n, signature: sig, symbol: c.symbol, recorded, seen: s, ok: true, line: `${label} landed on chain.` });
        else if (s === "unknown") out.push({ run: r.n, signature: sig, symbol: c.symbol, recorded, seen: s, ok: false, line: `${label}: the network did not answer, so this could not be checked.` });
        else out.push({ run: r.n, signature: sig, symbol: c.symbol, recorded, seen: s, ok: recorded === "PENDING", line: `${label} did not land. ${recorded === "PENDING" ? "The record says so too: nothing was sold." : "The record says it was confirmed."}` });
      }
  return out;
}

/**
 * The run the replay opens on: the newest run with a confirmed harvest that booked a loss. The
 * setup-day test harvest books none, so it is never picked while a real one exists.
 */
export function latestLandedHarvest<T extends { harvested: number; lossUsd: number }>(runs: T[]): T | null {
  return [...runs].reverse().find((r) => r.harvested > 0 && r.lossUsd > 0) ?? null;
}
