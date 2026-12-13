// Simulates a harvest for any wallet. Nothing is sent and no key is used.
// Usage: npm run dry-run -- <wallet address>
// With CG_API_KEY and SOLANA_RPC_URL set it reads CoinGecko and simulates directly.
// Otherwise it asks the hosted app named in HARVO_URL.
import { CgClient } from "../agent/cg.js";
import { dryRun, type DryRunResult } from "../agent/dryrun.js";
import { loadEnvFile } from "../agent/env.js";
import { connection } from "../agent/rpc.js";

loadEnvFile(process.env.HARVO_ENV ?? ".env");
const wallet = process.argv[2];
if (!wallet) {
  console.error("Usage: npm run dry-run -- <wallet address>");
  process.exit(2);
}

let r: DryRunResult;
if (process.env.CG_API_KEY && (process.env.SOLANA_RPC_URL || process.env.HELIUS_API_KEY)) {
  r = await dryRun(connection(), new CgClient(process.env.CG_API_KEY), wallet);
} else if (process.env.HARVO_URL) {
  const res = await fetch(`${process.env.HARVO_URL.replace(/\/$/, "")}/api/dry-run?wallet=${encodeURIComponent(wallet)}`);
  const j = (await res.json()) as DryRunResult & { error?: string };
  if (!res.ok) {
    console.error(j.error ?? `request failed with status ${res.status}`);
    process.exit(1);
  }
  r = j;
} else {
  console.error("Set HARVO_URL to the hosted app, or set CG_API_KEY and SOLANA_RPC_URL to run it directly.");
  process.exit(2);
}

console.log("SIMULATED, NOTHING SENT");
console.log(`wallet ${r.wallet}: ${r.portfolio.belowCostCount} coin(s) below cost, ${r.portfolio.totalLossUsd.toFixed(2)} USD down in total`);
for (const row of r.portfolio.rows) console.log(`  ${row.symbol.padEnd(8)} -${row.lossUsd.toFixed(2)} USD (${row.lossPct}% below average cost)  ${row.eligible ? "can be watched" : "not eligible: " + row.reason}`);
if (!r.picked || !r.outcome) {
  console.log("No coin here is both below cost and eligible.");
} else {
  console.log(`\nbiggest harvestable loss: ${r.picked.symbol}`);
  console.log(`outcome: ${r.outcome.code}. ${r.outcome.sentence}`);
  const q = r.harvest?.quote;
  if (q) console.log(`round trip cost ${q.costPct}%, swap vs CoinGecko price gap ${q.gapPct}%`);
  for (const c of r.harvest?.checks ?? []) console.log(`  ${c.pass ? "PASS" : "FAIL"} ${c.name}: ${c.detail}`);
}
console.log("\nData by CoinGecko. Not tax advice.");
