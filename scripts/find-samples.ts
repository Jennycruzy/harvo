// Finds public sample wallets for the dry-run page and the landing picture. Read only: nothing is sent and no key is used.
// Candidates are wallets that recently swapped the coins people keep, found from CoinGecko pool trades.
// Each is read for profit and loss, then the top ones go through the same dry run the app uses.
// Usage: npm run find-samples [-- --min-loss 100 --max-wallets 150 --write]
//        npm run find-samples -- --refresh-cache   (simulate the saved sample wallets again, keep the same wallets)
// With --write it rewrites web/lib/samples.ts with the three biggest passing wallets and today's date,
// and stores each one's dry-run result in web/lib/sample-results.json so the dry-run page can show it at once.
import { writeFileSync } from "node:fs";
import type { DryRunResult } from "../agent/dryrun.js";
import { SAMPLES_PICKED, SAMPLE_WALLETS } from "../web/lib/samples.js";
import { CG_BASE } from "../agent/constants.js";
import { CgClient } from "../agent/cg.js";
import { dryRun } from "../agent/dryrun.js";
import { loadEnvFile } from "../agent/env.js";
import { connection } from "../agent/rpc.js";
import { count } from "../agent/plural.js";
import { parseModels } from "../agent/note.js";
import { KEPT_COINS, heroFromResult, pickFromResult, rankSamples, samplesFile, type SamplePick } from "../agent/samples.js";

loadEnvFile(process.env.HARVO_ENV ?? ".env");
const arg = (name: string, d: number) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const minLoss = arg("min-loss", 100);
const maxWallets = arg("max-wallets", 150);
const dryRuns = arg("dry-runs", 14);
const key = process.env.CG_API_KEY;
if (!key) {
  console.error("CG_API_KEY is not set.");
  process.exit(2);
}
const cg = new CgClient(key);
/** Free OpenRouter models write the plain-English reason when OPENROUTER_API_KEY is set in the environment; otherwise the template does. The key is read from the environment only and is never written anywhere. */
const explain = process.env.OPENROUTER_API_KEY ? { apiKey: process.env.OPENROUTER_API_KEY, models: parseModels(process.env.NOTE_MODEL), timeoutMs: 25_000 } : undefined;
const RESULTS = new URL("../web/lib/sample-results.json", import.meta.url);
/** The saved dry-run results are keyed by wallet address. */
const saveResults = (m: Record<string, DryRunResult>) => writeFileSync(RESULTS, JSON.stringify(m) + "\n");

if (process.argv.includes("--refresh-cache")) {
  const out: Record<string, DryRunResult> = {};
  const conn0 = connection();
  for (const w of SAMPLE_WALLETS) {
    out[w.address] = await dryRun(conn0, new CgClient(key), w.address, undefined, explain);
    console.error(`${w.label}: ${out[w.address]!.outcome?.code ?? "no coin"}`);
  }
  saveResults(out);
  // The hero picture and the runs-page line come from these same results, so they cannot disagree with the dry-run page.
  const same = SAMPLE_WALLETS.map((w) => pickFromResult(w.address, out[w.address]!));
  if (same.every((p) => p.hero && p.hero.length)) writeFileSync(new URL("../web/lib/samples.ts", import.meta.url), samplesFile(same, SAMPLES_PICKED));
  const model = Object.values(out).map((r) => r.reason?.source ?? "none");
  console.log(`SIMULATED, NOTHING SENT\nweb/lib/sample-results.json and web/lib/samples.ts written (reasons: ${model.join(", ")})`);
  process.exit(0);
}
const results: Record<string, DryRunResult> = {};
const headers = { "x-cg-pro-api-key": key };
const get = async (path: string) => {
  const res = await fetch(`${CG_BASE}${path}`, { headers });
  return res.ok ? ((await res.json()) as { data?: any }) : null;
};

/** Run `fn` over `items` a few at a time. */
async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const t = items[next++]!;
        out.push(await fn(t));
      }
    }),
  );
  return out;
}

// 1. Wallets that swapped a coin people keep, from the trades of its deepest pool.
const swappers = new Set<string>();
for (const c of KEPT_COINS) {
  const pools = await get(`/onchain/networks/solana/tokens/${c.mint}/pools?page=1`);
  const top = pools?.data?.[0]?.attributes?.address as string | undefined;
  if (!top) continue;
  const trades = await get(`/onchain/networks/solana/pools/${top}/trades?trade_volume_in_usd_greater_than=300`);
  for (const t of trades?.data ?? []) if (t.attributes?.tx_from_address) swappers.add(t.attributes.tx_from_address as string);
  console.error(`${c.symbol}: ${swappers.size} wallets so far`);
}

// 2. Cheap read of profit and loss and balances: keep wallets with a big loss in a coin people keep.
const kept = new Map(KEPT_COINS.map((c) => [c.mint, c.symbol]));
const wallets = [...swappers].slice(0, maxWallets);
const big = (
  await pool(wallets, 4, async (w) => {
    try {
      const [bal, pnl] = await Promise.all([cg.walletBalances(w), cg.walletPnl(w)]);
      const avg = new Map(pnl.json.data.attributes.token_stats.map((t) => [t.address, t.average_buy_price_usd != null ? Number(t.average_buy_price_usd) : null]));
      let loss = 0;
      for (const b of bal.json.data.attributes.balances) {
        const cost = avg.get(b.address);
        if (!kept.has(b.address) || cost == null || b.price_usd == null) continue;
        const price = Number(b.price_usd);
        if (cost > price) loss += (Number(b.balance_raw) / 10 ** b.decimals) * (cost - price);
      }
      return { w, loss };
    } catch {
      return { w, loss: 0 };
    }
  })
)
  .filter((x) => x.loss >= minLoss)
  .sort((a, b) => b.loss - a.loss);
console.error(`${wallets.length} wallets read, ${big.length} with at least $${minLoss} down in a coin people keep`);

// 3. The same dry run the app uses: only wallets where it passes every check count.
const conn = connection();
const found: SamplePick[] = [];
for (const { w } of big.slice(0, dryRuns)) {
  try {
    const r = await dryRun(conn, new CgClient(key), w, undefined, explain);
    const checks = r.harvest?.checks ?? [];
    if (!r.canHarvest || !r.picked || !checks.length || !checks.every((c) => c.pass)) {
      console.error(`${w.slice(0, 6)}: does not pass (${r.outcome?.code ?? "no coin"})`);
      continue;
    }
    results[w] = r;
    found.push({
      address: w,
      symbol: r.picked.symbol,
      lossUsd: Number(r.outcome?.numbers.lossUsd ?? 0),
      rows: r.portfolio.rows.map((x) => ({ symbol: x.symbol, units: x.units, paidUsd: x.units * x.avgCostUsd, nowUsd: x.valueUsd, lossUsd: x.lossUsd })),
    });
    console.error(`${w.slice(0, 6)}: passes, ${r.picked.symbol}: would book $${Number(r.outcome?.numbers.lossUsd ?? 0).toFixed(2)} of $${r.picked.lossUsd.toFixed(2)} below cost`);
  } catch (e) {
    console.error(`${w.slice(0, 6)}: could not simulate (${(e as Error).message.slice(0, 60)})`);
  }
}

const picks = rankSamples(found);

// 4. The landing picture is the biggest sample's picked coin, taken from the same saved dry run the dry-run page shows.
if (picks[0]) picks[0].hero = heroFromResult(results[picks[0].address]!);

console.log("SIMULATED, NOTHING SENT");
for (const p of picks) console.log(`${p.address}  ${p.symbol}  would book $${p.lossUsd.toFixed(2)}  (${count(p.rows.length, "coin")} below cost)`);
if (picks[0]?.hero) console.log(`landing picture: ${picks[0].hero.map((h) => `${h.symbol} $${h.lossUsd.toFixed(2)}`).join(", ")}`);
if (picks.length < 3) console.log(`Only ${picks.length} wallet(s) passed. Lower --min-loss or raise --max-wallets to look wider.`);
if (process.argv.includes("--write") && picks.length === 3) {
  writeFileSync(new URL("../web/lib/samples.ts", import.meta.url), samplesFile(picks, new Date().toISOString().slice(0, 10)));
  saveResults(Object.fromEntries(picks.map((p) => [p.address, results[p.address]!])));
  console.log("web/lib/samples.ts and web/lib/sample-results.json written");
}
