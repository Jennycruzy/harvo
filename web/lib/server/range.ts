import "server-only";
import { rangeLead, dipWindow } from "@agent/dip";
import { topPool } from "@agent/cg";
import { cgClient } from "./clients";

const COINS: Array<[string, string]> = [
  ["WIF", "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"],
  ["BONK", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"],
  ["POPCAT", "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr"],
];

let cached: { at: number; text: string | null } | null = null;
const SIX_HOURS = 6 * 3_600_000;

/** The daily range of three well-known coins, worked out with the same code and window as the dry run. Null when CoinGecko cannot be read. */
export async function landingRange(): Promise<string | null> {
  if (cached && Date.now() - cached.at < SIX_HOURS) return cached.text;
  let text: string | null = null;
  try {
    const cg = cgClient();
    const parts = await Promise.all(
      COINS.map(async ([symbol, mint]) => {
        const pool = topPool((await cg.tokenPools(mint)).json)?.address;
        if (!pool) throw new Error("no pool");
        const w = dipWindow((await cg.poolHourly(pool)).json.data?.attributes?.ohlcv_list ?? []);
        if (w.medianDailyRangePct === null) throw new Error("no range");
        return { symbol, pct: w.medianDailyRangePct, days: w.days };
      }),
    );
    const days = Math.min(...parts.map((p) => p.days));
    const list = parts.map((p) => `${p.pct.toFixed(1)}% for ${p.symbol}`);
    text = `${rangeLead(days)} was ${list.slice(0, -1).join(", ")} and ${list.at(-1)}.`;
  } catch {
    text = null;
  }
  cached = { at: Date.now(), text };
  return text;
}
