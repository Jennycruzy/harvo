// Buys a few long-tail coins into the demo owner wallet, chosen with CoinGecko data.
// Usage: --usd 1.2 --count 3 [--send]. Picks deep pools whose token check passes.
import { VersionedTransaction } from "@solana/web3.js";
import { CgClient, parseTokenInfo, topPool } from "../../agent/cg.js";
import { WSOL_MINT } from "../../agent/constants.js";
import { safetyFailure } from "../../agent/decide.js";
import { getQuote, getSwapTransaction } from "../../agent/jupiter.js";
import { readMintExtensions } from "../../agent/onchain.js";
import { need } from "../../agent/env.js";
import { ownerKey, parseFlags, setup, simulateThenMaybeSend } from "./common.js";

const { send, args } = parseFlags(process.argv.slice(2));
const { c } = setup();
const usd = Number(args.get("usd") ?? "1.2");
const count = Number(args.get("count") ?? "3");
const owner = ownerKey();
const cg = new CgClient(need("CG_API_KEY"));

const solUsd = (await cg.solUsd()).json.solana.usd;
const trending = await cg.get<{ data: Array<{ relationships: { base_token: { data: { id: string } } }; attributes: { name: string; reserve_in_usd: string } }> }>(
  "/onchain/networks/solana/pools?page=1&sort=h24_volume_usd_desc&include=base_token",
  () => ({}),
);
const picks: Array<{ mint: string; name: string }> = [];
for (const p of trending.json.data) {
  if (picks.length >= count) break;
  const mint = p.relationships.base_token.data.id.replace("solana_", "");
  if (mint === WSOL_MINT || picks.some((x) => x.mint === mint)) continue;
  const reserve = Number(p.attributes.reserve_in_usd);
  if (!(reserve >= 250_000)) continue;
  const info = parseTokenInfo((await cg.tokenInfo(mint)).json);
  const pool = topPool((await cg.tokenPools(mint)).json);
  if (safetyFailure(info, pool?.reserveUsd ?? null) !== null) continue;
  const ext = await readMintExtensions(c, mint);
  if (ext.program !== "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA") continue;
  picks.push({ mint, name: p.attributes.name });
}
console.log(`chosen: ${picks.map((x) => `${x.name} ${x.mint}`).join(", ")}`);
for (const pick of picks) {
  const lamports = Math.round((usd / solUsd) * 1e9);
  const quote = await getQuote({ inputMint: WSOL_MINT, outputMint: pick.mint, amount: String(lamports), slippageBps: 100 });
  const { swapTransaction } = await getSwapTransaction({ quote, user: owner.publicKey.toBase58() });
  const tx = VersionedTransaction.deserialize(Buffer.from(swapTransaction, "base64"));
  await simulateThenMaybeSend(c, tx, [owner], send, `buy $${usd} of ${pick.name}`);
}
