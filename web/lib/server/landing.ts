import "server-only";
import type { RunFile } from "@agent/record";
import { harvestStates, sigsToCheck, type ChainSeen, type HarvestState } from "@agent/landed";
import { chunks, mapLimit } from "@agent/pool";
import { rpc } from "./clients";

const MISSING_FOR_MS = 60_000;
const cache = new Map<string, { seen: ChainSeen; at: number }>();

/** Ask the chain about each signature, in batches. A landed or failed answer is kept for good; a missing one for a minute. */
export async function chainSeen(sigs: string[]): Promise<Map<string, ChainSeen>> {
  const now = Date.now();
  const out = new Map<string, ChainSeen>();
  const ask: string[] = [];
  for (const s of new Set(sigs)) {
    const hit = cache.get(s);
    if (hit && (hit.seen !== "missing" || now - hit.at < MISSING_FOR_MS)) out.set(s, hit.seen);
    else ask.push(s);
  }
  // getSignatureStatuses takes up to 256 signatures a call; a few calls go at once.
  await mapLimit(chunks(ask, 256), 4, async (batch) => {
    try {
      const res = await rpc().getSignatureStatuses(batch, { searchTransactionHistory: true });
      batch.forEach((s, k) => {
        const v = res.value[k];
        const seen: ChainSeen = !v ? "missing" : v.err ? "failed" : "landed";
        cache.set(s, { seen, at: now });
        out.set(s, seen);
      });
    } catch {
      for (const s of batch) out.set(s, "unknown");
    }
  });
  return out;
}

/** The state of every harvest in these runs, asking the chain only about the ones that were merely sent. */
export async function statesFor(runs: RunFile[], now = new Date()): Promise<Record<string, HarvestState>> {
  const sigs = sigsToCheck(runs);
  return harvestStates(runs, sigs.length ? await chainSeen(sigs) : new Map(), now);
}
