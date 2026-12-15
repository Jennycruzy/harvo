import "server-only";
import type { Watched } from "@agent/watch";
import { loadIndex, loadRun } from "./data";

/** The newest watched field from the last few runs. Null when no run carries one yet or the record cannot be read. */
export async function latestWatched(): Promise<{ run: number; watched: Watched } | null> {
  try {
    const idx = (await loadIndex()).runs;
    for (const e of idx.slice(-6).reverse()) {
      const r = await loadRun(e.n);
      if (r?.watched) return { run: r.n, watched: r.watched };
    }
  } catch {
    /* the line is simply left out */
  }
  return null;
}
