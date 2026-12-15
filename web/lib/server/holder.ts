import "server-only";
import { latestHolderHarvest } from "@agent/ownwork";
import type { RunFile } from "@agent/record";
import { loadHarvestRuns } from "./data";
import { statesFor } from "./landing";

/** The newest landed harvest on a real holder's wallet, from the record. Null when there is none or the record cannot be read. */
export async function holderHarvestRun(): Promise<RunFile | null> {
  try {
    const runs = await loadHarvestRuns();
    return latestHolderHarvest(runs, await statesFor(runs));
  } catch {
    return null;
  }
}
