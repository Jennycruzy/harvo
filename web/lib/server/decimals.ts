import "server-only";
import { PublicKey } from "@solana/web3.js";
import type { RunFile } from "@agent/record";
import { rpc } from "./clients";

const cache = new Map<string, number>();

/** Decimals of every coin mentioned in a run, read from the token mints on chain. */
export async function decimalsFor(run: RunFile): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const c = rpc();
  for (const mint of new Set(run.owners.flatMap((o) => o.coins.map((x) => x.mint)))) {
    if (!cache.has(mint)) {
      try {
        const info = (await c.getParsedAccountInfo(new PublicKey(mint))).value?.data as { parsed?: { info?: { decimals?: number } } } | undefined;
        const d = info?.parsed?.info?.decimals;
        if (typeof d === "number") cache.set(mint, d);
      } catch {
        /* leave it out: the page shows base units as unknown instead of guessing */
      }
    }
    const d = cache.get(mint);
    if (d !== undefined) out[mint] = d;
  }
  return out;
}
