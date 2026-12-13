// One manual harvest on the demo wallet, to prove the real flow end to end.
// Usage: --coin WIF [--usd 0.5] [--allow-no-loss yes] [--send]
// The coin must have the agent's permission already (run grant first). It is simulated and checked
// like every scheduled run; with --send the agent sends it.
import { CgClient } from "../../agent/cg.js";
import { AGENT_ADDRESS } from "../../agent/constants.js";
import { need } from "../../agent/env.js";
import { prepareHarvest } from "../../agent/harvest.js";
import { loadOwners } from "../../agent/owners.js";
import { readTokenAccount } from "../../agent/onchain.js";
import { recordRun } from "../../agent/record.js";
import { sentenceFor } from "../../agent/decide.js";
import { sendChecked, sendMemo } from "../../agent/send.js";
import { join } from "node:path";
import { agentKey, parseFlags, setup } from "./common.js";

const { send, args } = parseFlags(process.argv.slice(2));
const { c } = setup();
const agent = agentKey();
const symbol = args.get("coin");
const usd = Number(args.get("usd") ?? "0.5");
const owners = loadOwners(join(need("DATA_DIR"), "owners"));
const file = owners.find((o) => o.settings.coins.some((x) => x.symbol === symbol));
const coin = file?.settings.coins.find((x) => x.symbol === symbol);
if (!file || !coin) throw new Error("coin not found in the owner settings");

const cg = new CgClient(need("CG_API_KEY"));
const price = Number((await cg.tokenPrices([coin.mint])).json.data.attributes.token_prices[coin.mint]);
const pool = (await cg.tokenPools(coin.mint)).json.data[0]!;
const solUsd = (await cg.solUsd()).json.solana.usd;
const onchain = await readTokenAccount(c, coin.ata);
if (onchain.delegate !== AGENT_ADDRESS) throw new Error("the agent does not hold the permission on this coin");
const pnl = (await cg.walletPnl(file.settings.owner)).json.data.attributes.token_stats.find((t) => t.address === coin.mint);
const avg = pnl?.average_buy_price_usd != null ? Number(pnl.average_buy_price_usd) : null;
console.log(`price $${price}, average cost ${avg === null ? "unknown" : "$" + avg}`);
if ((avg === null || price >= avg) && args.get("allow-no-loss") !== "yes") {
  throw new Error("the coin is not below its average cost, so there is no loss to book. Pass --allow-no-loss yes only to prove the transaction itself.");
}
const amountRaw = BigInt(Math.floor((usd / price) * 10 ** coin.decimals));
console.log(`selling ${Number(amountRaw) / 10 ** coin.decimals} ${symbol} (about $${usd}); permission left ${onchain.delegatedAmount}`);

const attempt = await prepareHarvest({
  connection: c, owner: file.settings.owner, coin, settings: file.settings, amountRaw, priceUsd: price,
  twinPriceUsd: null, solUsd, poolReserveUsd: Number(pool.attributes.reserve_in_usd), withApprove: false, memo: `harvo harvest ${symbol}`,
});
console.log(JSON.stringify(attempt.partial.checks ?? attempt.partial, null, 2));
if (!attempt.ok) throw new Error(`not sent: ${attempt.code}`);
if (!send) {
  console.log("SIMULATED, NOTHING SENT (add --send to send)");
} else {
  const r = await sendChecked(c, agent, attempt.build.tx);
  console.log(`sent ${r.signature} (${r.status})`);
  const noLoss = avg === null || price >= avg;
  const code = r.status === "CONFIRMED" ? "HARVESTED" : "PENDING";
  const lossUsd = noLoss ? 0 : (Number(amountRaw) / 10 ** coin.decimals) * (avg! - price);
  const run = await recordRun(
    need("DATA_DIR"),
    {
      slot: new Date().toISOString(), version: "manual", mode: "live", durationMs: 0,
      alerts: noLoss ? ["test harvest, no loss booked"] : ["manual harvest"],
      owners: [{
        owner: file.settings.owner, settingsHash: file.hash,
        coins: [{
          mint: coin.mint, symbol: symbol!, code, sentence: noLoss ? "Test harvest, no loss booked. " + sentenceFor(code) : sentenceFor(code), cg: cg.refs,
          numbers: { ...attempt.partial.numbers, amountRaw: amountRaw.toString(), priceUsd: price, avgCostUsd: avg ?? undefined, lossUsd: Number(lossUsd.toFixed(6)), note: noLoss ? "test harvest, no loss booked" : "manual harvest" },
          quote: attempt.partial.quote, checks: attempt.partial.checks, sim: attempt.partial.sim, tx: { signature: r.signature, status: r.status === "CONFIRMED" ? "CONFIRMED" : "PENDING" },
        }],
      }],
    },
    (text) => sendMemo(c, agent, text),
  );
  console.log(`recorded as run ${run.n}; commit and push the data branch to publish it`);
}
