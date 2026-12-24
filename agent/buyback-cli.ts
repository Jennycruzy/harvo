import { PublicKey } from "@solana/web3.js";
import { runBuyback } from "./buyback.js";
import { CgClient } from "./cg.js";
import { HARVO_MINT, WSOL_MINT } from "./constants.js";
import { connection, loadKeypair } from "./rpc.js";

/** One buyback run. It sends only with BUYBACK_LIVE=1 and its own key; otherwise it says what it would do. */
async function main(): Promise<void> {
  const path = process.env.BUYBACK_KEYPAIR_PATH;
  const key = path ? loadKeypair(path) : null;
  const wallet = key?.publicKey ?? new PublicKey(process.argv[2] ?? "");
  const cg = new CgClient(process.env.CG_API_KEY ?? "");
  const r = await runBuyback({
    connection: connection(), wallet, key: process.env.BUYBACK_LIVE === "1" ? key : null,
    prices: async () => {
      const p = (await cg.tokenPrices([HARVO_MINT, WSOL_MINT])).json.data.attributes.token_prices;
      return { solUsd: Number(p[WSOL_MINT]), coinUsd: Number(p[HARVO_MINT]) };
    },
  });
  console.log(JSON.stringify({ at: new Date().toISOString(), ...r }));
  if (r.failed) process.exitCode = 1;
}

main().catch((e: unknown) => {
  // An address with a key in it can sit inside a network error, so only the first line without links is shown.
  console.error(`buyback: ${String((e as Error).message).split("\n")[0]!.replace(/https?:\S+/g, "(address)")}`);
  process.exitCode = 1;
});
