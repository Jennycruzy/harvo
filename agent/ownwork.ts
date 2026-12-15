import { count } from "./plural.js";
import { isTestHarvest } from "./decide.js";
import { FIRST_TIMED_RUN } from "./runkind.js";
import { isHolderWallet } from "./wallets.js";
import type { HarvestState } from "./landed.js";
import type { RunFile } from "./record.js";

export interface OwnWork {
  /** Landed harvests that booked a loss, one per coin, from runs the timer started. */
  coins: Array<{ run: number; owner: string; symbol: string; lossUsd: number }>;
  /** Run numbers, oldest first, each once. */
  runs: number[];
  wallets: number;
  /** Wallets that never had a hand-started test harvest. */
  realHolders: number;
}

/** What the agent did on its own: landed loss-booking harvests from timer runs, read from the run files. */
export function ownWork(runs: RunFile[], states: Record<string, HarvestState>): OwnWork {
  const testOwners = new Set<string>();
  for (const r of runs) for (const o of r.owners) if (o.coins.some(isTestHarvest)) testOwners.add(o.owner);
  const coins: OwnWork["coins"] = [];
  for (const r of runs) {
    if (r.n < FIRST_TIMED_RUN) continue;
    for (const o of r.owners)
      for (const c of o.coins) {
        if (c.code !== "HARVESTED" || isTestHarvest(c) || !c.tx) continue;
        const loss = Number(c.numbers.lossUsd ?? 0);
        const landed = states[c.tx.signature] === "landed" || (states[c.tx.signature] === undefined && c.tx.status === "CONFIRMED");
        if (loss > 0 && landed) coins.push({ run: r.n, owner: o.owner, symbol: c.symbol, lossUsd: loss });
      }
  }
  const owners = new Set(coins.map((c) => c.owner));
  return { coins, runs: [...new Set(coins.map((c) => c.run))], wallets: owners.size, realHolders: [...owners].filter((o) => !testOwners.has(o)).length };
}

/** "Harvested on its own: 4 times for 2 wallets, one of them a real holder." */
export function ownWorkText(w: OwnWork): string {
  const n = w.coins.length;
  const times = `${n} ${n === 1 ? "time" : "times"}`;
  const holder = w.realHolders === 0 ? "" : w.wallets === 1 ? ", a real holder" : `, ${w.realHolders === 1 ? "one" : w.realHolders} of them a real holder${w.realHolders === 1 ? "" : "s"}`;
  return `Harvested on its own: ${times} for ${count(w.wallets, "wallet")}${holder}`;
}

/** The newest run with a landed, loss-booking harvest on a real holder's wallet. The demo wallet's harvests do not count as "the real harvest". */
export function latestHolderHarvest(runs: RunFile[], states: Record<string, HarvestState>): RunFile | null {
  const landed = (c: RunFile["owners"][number]["coins"][number]) =>
    c.code === "HARVESTED" && !isTestHarvest(c) && Boolean(c.tx) && Number(c.numbers.lossUsd ?? 0) > 0 && (states[c.tx!.signature] === "landed" || (states[c.tx!.signature] === undefined && c.tx!.status === "CONFIRMED"));
  return [...runs].sort((a, b) => b.n - a.n).find((r) => r.owners.some((o) => isHolderWallet(o.owner) && o.coins.some(landed))) ?? null;
}
