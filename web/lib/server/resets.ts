import "server-only";
import { resetLookup, type ResetLookup } from "@agent/costreset";
import { sigsToCheck } from "@agent/landed";
import { loadHarvestRuns } from "./data";
import { chainSeen } from "./landing";

/** Signatures of harvests that were only sent and that the chain shows landed. */
export async function landedPendingSigs(runs: Awaited<ReturnType<typeof loadHarvestRuns>>): Promise<Set<string>> {
  const sigs = sigsToCheck(runs);
  const seen = sigs.length ? await chainSeen(sigs) : new Map();
  return new Set(sigs.filter((s) => seen.get(s) === "landed"));
}

/** The cost resets for one wallet, from the harvests in the record that landed. If the record cannot be read, no reset is applied. */
export async function resetsFor(owner: string): Promise<ResetLookup | undefined> {
  try {
    const runs = await loadHarvestRuns();
    return resetLookup(runs, owner, await landedPendingSigs(runs));
  } catch {
    return undefined;
  }
}
