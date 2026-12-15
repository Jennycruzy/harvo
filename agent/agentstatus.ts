import { count } from "./plural.js";
import type { RunFile } from "./record.js";

const SLOT_MS = 30 * 60_000;

/** "Watching 4 coins on 2 wallets. Next check 15:30 UTC." from the latest run: its coins and wallets, and its slot plus 30 minutes. */
export function agentStatus(run: Pick<RunFile, "slot" | "owners">): string | null {
  const t = Date.parse(run.slot);
  if (!Number.isFinite(t)) return null;
  const owners = run.owners.filter((o) => o.coins.length > 0);
  const coins = owners.reduce((s, o) => s + o.coins.length, 0);
  const next = new Date(t + SLOT_MS).toISOString().slice(11, 16);
  return `Watching ${count(coins, "coin")} on ${count(owners.length, "wallet")}. Next check ${next} UTC.`;
}
