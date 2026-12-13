// Buys a few long-tail coins into the demo owner wallet, chosen with CoinGecko data.
// Usage: --usd 1.2 --count 3 [--mints MINT,MINT] [--send].
// Without --mints it picks established coins from CoinGecko: pools older than 30 days with at least $250k reserve, token check passing.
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
interface PoolRow { attributes: { name: string; reserve_in_usd: string; base_token_price_usd: string }; relationships: { base_token: { data: { id: string } } } }
const picks: Array<{ mint: string; name: string }> = [];
const forced = (args.get("mints") ?? "").split(",").filter(Boolean);
if (forced.length) {
  for (const mint of forced) picks.push({ mint, name: mint.slice(0, 6) });
} else {
  const pools = await cg.get<{ data: PoolRow[] }>(
    "/onchain/pools/megafilter?networks=solana&reserve_in_usd_min=250000&pool_created_hour_min=720&fdv_usd_max=2000000000&sort=h24_volume_usd_desc&include=base_token&page=1",
    () => ({}),
  );
  const skip = new Set([WSOL_MINT, "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
  for (const p of pools.json.data) {
    if (picks.length >= count) break;
    const mint = p.relationships.base_token.data.id.replace("solana_", "");
    const price = Number(p.attributes.base_token_price_usd);
    if (skip.has(mint) || picks.some((x) => x.mint === mint) || (price > 0.97 && price < 1.03)) continue;
    const info = parseTokenInfo((await cg.tokenInfo(mint)).json);
    const pool = topPool((await cg.tokenPools(mint)).json);
    if (safetyFailure(info, pool?.reserveUsd ?? null) !== null) continue;
    const ext = await readMintExtensions(c, mint);
    if (ext.program !== "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA") continue;
    picks.push({ mint, name: p.attributes.name });
  }
}
console.log(`chosen: ${picks.map((x) => `${x.name} ${x.mint}`).join(", ")}`);
for (const pick of picks) {
  const lamports = Math.round((usd / solUsd) * 1e9);
  const quote = await getQuote({ inputMint: WSOL_MINT, outputMint: pick.mint, amount: String(lamports), slippageBps: 100 });
  const { swapTransaction } = await getSwapTransaction({ quote, user: owner.publicKey.toBase58() });
  const tx = VersionedTransaction.deserialize(Buffer.from(swapTransaction, "base64"));
  await simulateThenMaybeSend(c, tx, [owner], send, `buy $${usd} of ${pick.name}`);
}
