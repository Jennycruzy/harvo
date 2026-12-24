import "server-only";
import { harvestCards, parseCardId, type HarvestCard } from "@agent/card";
import { loadRun } from "./data";
import { statesFor } from "./landing";

/** The card for an address like /h/59, or null when that run has no such harvest. */
export async function loadCard(id: string): Promise<HarvestCard | null> {
  const at = parseCardId(id);
  const run = at ? await loadRun(at.run) : null;
  if (!at || !run) return null;
  return harvestCards(run, await statesFor([run])).find((c) => c.id === id) ?? null;
}
