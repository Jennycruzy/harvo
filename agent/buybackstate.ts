import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** What the buyback last did, published with the run record so anyone can see that it is still looking. */
export interface BuybackState {
  checkedAt: string;
  said: string;
  failed: boolean;
  split: boolean;
  /** Since when there was enough SOL to buy and no buy was made; null when it is not waiting. */
  heldSince: string | null;
  /** Signatures of the burns it sent, oldest first. They are a list to look up; the chain decides what counts. */
  burns: string[];
}

const SIG = /^[1-9A-HJ-NP-Za-km-z]{60,100}$/;
/** The timer fires once an hour at a random minute, so two hours can pass between two looks. */
const STALE_MIN = 150;
/** A price can be wrong for a while; a whole day without a buy needs a person. */
const HELD_MIN = 24 * 60;

export function parseBuybackState(text: string | null): BuybackState | null {
  try {
    const s = JSON.parse(text ?? "") as BuybackState;
    if (!Number.isFinite(Date.parse(s.checkedAt)) || !Array.isArray(s.burns)) return null;
    return { checkedAt: s.checkedAt, said: String(s.said ?? ""), failed: s.failed === true, split: s.split === true, heldSince: Number.isFinite(Date.parse(s.heldSince ?? "")) ? s.heldSince : null, burns: s.burns.filter((b) => typeof b === "string" && SIG.test(b)) };
  } catch { return null; }
}

/** The state after one more run. */
export function nextState(before: BuybackState | null, r: { said: string; failed: boolean; split: boolean; sent: string | null; held: boolean }, now = new Date()): BuybackState {
  const burns = before?.burns ?? [];
  return { checkedAt: now.toISOString(), said: r.said, failed: r.failed, split: r.split, heldSince: r.held ? before?.heldSince ?? now.toISOString() : null, burns: r.sent && !burns.includes(r.sent) ? [...burns, r.sent] : burns };
}

/** Beside the record's folder, not in it: only the agent's own run writes there. */
export const statePath = (dataDir: string): string => join(dirname(dataDir), "harvo-buyback.json");
export function readState(path: string): BuybackState | null {
  try { return existsSync(path) ? parseBuybackState(readFileSync(path, "utf8")) : null; } catch { return null; }
}

export function writeState(path: string, s: BuybackState): void {
  writeFileSync(`${path}.new`, JSON.stringify(s, null, 2) + "\n");
  renameSync(`${path}.new`, path);
}

/** Puts the state into the record that is about to be published. A missing or broken state never stops a run. */
export function publishState(dataDir: string): void {
  const s = readState(statePath(dataDir));
  if (!s) return;
  mkdirSync(join(dataDir, "state"), { recursive: true });
  writeState(join(dataDir, "state", "buyback.json"), s);
}

/** What a person should look at, or nothing. */
export function stateProblems(s: BuybackState | null, now = new Date()): string[] {
  if (!s) return ["buyback: it has never run"];
  const age = (now.getTime() - Date.parse(s.checkedAt)) / 60_000;
  return [...(age > STALE_MIN ? [`buyback: last look was ${Math.round(age)} minutes ago`] : []), ...(s.failed ? [`buyback: ${s.said}`] : []), ...(s.heldSince && now.getTime() - Date.parse(s.heldSince) > HELD_MIN * 60_000 ? [`buyback: it has SOL and has not bought since ${s.heldSince}. ${s.said}`] : [])];
}
