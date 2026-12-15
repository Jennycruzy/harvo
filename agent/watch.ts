import type { DryRunResult } from "./dryrun.js";
import { count } from "./plural.js";

/**
 * What the agent saw when it dry-ran the public sample wallets during a timer run. Simulated only: nothing was sent,
 * no grant exists for these wallets, and none of it is a harvest. It is kept apart from `owners` so no counter,
 * CSV row or loss total can pick it up.
 */
export interface Watched {
  simulated: true;
  /** When the sample wallets were read. */
  at: string;
  wallets: WatchedWallet[];
  /** Loss the passing simulations would book, summed. Not booked, not a harvest. */
  wouldBookUsd: number;
  /** How many coins passed every check. */
  coins: number;
  /** Plain words when the sample wallets were not all read this run. */
  skipped?: string;
}

export interface WatchedWallet {
  label: string;
  address: string;
  /** Outcome code of the simulation, or null when it was not read. */
  code: string | null;
  symbol: string | null;
  passed: boolean;
  wouldBookUsd: number;
}

export interface WatchOptions {
  wallets: Array<{ label: string; address: string }>;
  /** The dry run of one wallet. Read only. */
  dry: (address: string) => Promise<DryRunResult>;
  /** Stop waiting after this long and say so. */
  budgetMs: number;
  now?: Date;
}

const SLOW = "CoinGecko or the RPC was slow, so not every sample wallet was read this run.";

/** Dry-run every sample wallet side by side, wait at most `budgetMs`, and report what finished. */
export async function watchSamples(o: WatchOptions): Promise<Watched> {
  const at = (o.now ?? new Date()).toISOString();
  const read = new Map<string, WatchedWallet>();
  let failed = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((done) => { timer = setTimeout(done, o.budgetMs); });
  const work = Promise.all(o.wallets.map(async (w) => {
    try {
      const r = await o.dry(w.address);
      const checks = r.harvest?.checks ?? [];
      const passed = r.canHarvest && checks.length > 0 && checks.every((c) => c.pass);
      read.set(w.address, { label: w.label, address: w.address, code: r.outcome?.code ?? null, symbol: r.picked?.symbol ?? null, passed, wouldBookUsd: passed ? Number(r.outcome?.numbers.lossUsd ?? 0) : 0 });
    } catch {
      failed++;
    }
  }));
  await Promise.race([work, deadline]);
  clearTimeout(timer);
  const wallets = o.wallets.map((w) => read.get(w.address) ?? { label: w.label, address: w.address, code: null, symbol: null, passed: false, wouldBookUsd: 0 });
  const done = wallets.filter((w) => w.code !== null || w.passed).length;
  const passing = wallets.filter((w) => w.passed);
  return {
    simulated: true,
    at,
    wallets,
    wouldBookUsd: Number(passing.reduce((s, w) => s + w.wouldBookUsd, 0).toFixed(2)),
    coins: passing.length,
    ...(done < wallets.length || failed ? { skipped: SLOW } : {}),
  };
}

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "Watching 3 public wallets: today the same checks would book $17,066.77 across 3 coins (simulated, nothing sent)". */
export function watchedLine(w: Watched): string {
  const n = w.wallets.length;
  const head = `Watching ${count(n, "public wallet")}: today the same checks would book ${money(w.wouldBookUsd)} across ${count(w.coins, "coin")} (simulated, nothing sent)`;
  return w.skipped ? `${head}. ${w.skipped}` : head;
}
