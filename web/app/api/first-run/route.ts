import { displaySentence } from "@agent/decide";
import { harvestCards } from "@agent/card";
import { statesFor } from "@/lib/server/landing";
import { firstRunFor } from "@/lib/server/data";
import { fail, json, limited } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** What the agent did with a permission the first time it looked, for the page that waits after signing. Read from the public record. */
export async function GET(req: Request) {
  const blocked = limited(req, "first-run", 60);
  if (blocked) return blocked;
  try {
    const q = new URL(req.url).searchParams;
    const owner = q.get("owner") ?? "";
    const hash = q.get("hash") ?? "";
    const since = Number(q.get("since"));
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(owner) || !/^[0-9a-f]{64}$/.test(hash) || !Number.isFinite(since)) return json({ error: "Not a permission." }, 400);
    const run = await firstRunFor(owner, hash, since);
    if (!run) return json({ run: null });
    const cards = harvestCards(run, await statesFor([run]).catch(() => ({})));
    const coins = run.owners.find((o) => o.owner === owner)!.coins;
    return json({ run: run.n, coins: coins.map((c) => ({ mint: c.mint, symbol: c.symbol, code: c.code, sentence: displaySentence(c), lossUsd: c.numbers.lossUsd ?? null, costUsd: c.quote?.costUsd ?? null, tx: c.tx?.signature ?? null, card: cards.find((k) => k.tx === c.tx?.signature)?.id ?? null })) });
  } catch (e) {
    return fail(e);
  }
}
