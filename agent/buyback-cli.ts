import { PublicKey } from "@solana/web3.js";
import { LAMPORTS, reasonOf, runBuyback, splitProblem } from "./buyback.js";
import { buybackKeyFor } from "./buybackkey.js";
import { nextState, readState, statePath, writeState } from "./buybackstate.js";
import { CgClient } from "./cg.js";
import { BUYBACK_WALLET, HARVO_MINT, WSOL_MINT } from "./constants.js";
import { readFeeSplit } from "./pumpfees.js";
import { connection } from "./rpc.js";

/**
 * One buyback run. It sends only with BUYBACK_LIVE=1 and its own key; otherwise it says what it would do.
 * `--check` looks at the key and the fee split and does nothing else. `--timer` is the hourly run: there, not being able
 * to send is a failure, and every run is written down for the burns page and the health check.
 */
async function main(): Promise<void> {
  const [arg] = process.argv.slice(2);
  const path = process.env.BUYBACK_KEYPAIR_PATH;
  const readKey = () => (path ? buybackKeyFor(path, BUYBACK_WALLET) : null);
  if (arg === "--check") {
    const key = readKey();
    if (!key) throw new Error("no key file is set");
    const split = await readFeeSplit(connection(), new PublicKey(HARVO_MINT));
    const wrong = split && splitProblem(split.shares, key.publicKey.toBase58());
    console.log(`The key fits the buyback wallet ${BUYBACK_WALLET}.`);
    console.log(split ? `The fee split on chain: ${split.shares.map((s) => `${s.address.toBase58()} ${s.bps / 100}%`).join(", ")}.` : "The coin has no fee split yet.");
    if (wrong) throw new Error(wrong);
    return;
  }
  const timer = arg === "--timer";
  const live = process.env.BUYBACK_LIVE === "1";
  const out = process.env.DATA_DIR ? statePath(process.env.DATA_DIR) : null;
  let key: ReturnType<typeof readKey> = null;
  const note = (r: { said: string; failed: boolean; split: boolean; sent: string | null; held: boolean }) => { if (out && (timer || (key && live))) writeState(out, nextState(readState(out), r)); };
  try {
    key = readKey();
    if (timer && !(key && live)) throw new Error("the timer is on, but the key or BUYBACK_LIVE=1 is missing");
    const cap = process.env.BUYBACK_MAX_SOL ? BigInt(Math.floor(Number(process.env.BUYBACK_MAX_SOL) * Number(LAMPORTS))) : undefined;
    const cg = new CgClient(process.env.CG_API_KEY ?? "");
    const r = await runBuyback({
      connection: connection(), wallet: key?.publicKey ?? new PublicKey(arg ?? ""), key: live ? key : null, cap,
      beforeSend: (sent) => note({ said: "A buy is on its way.", failed: false, split: (out && readState(out)?.split) || false, sent, held: true }),
      prices: async () => {
        const p = (await cg.tokenPrices([HARVO_MINT, WSOL_MINT])).json.data.attributes.token_prices;
        return { solUsd: Number(p[WSOL_MINT]), coinUsd: Number(p[HARVO_MINT]) };
      },
    });
    console.log(JSON.stringify({ at: new Date().toISOString(), ...r }));
    note(r);
    if (r.failed) process.exitCode = 1;
  } catch (e) {
    note({ said: `The run stopped: ${reasonOf(e)}.`, failed: true, split: (out && readState(out)?.split) || false, sent: null, held: Boolean(out && readState(out)?.heldSince) });
    throw e;
  }
}

main().catch((e: unknown) => {
  console.error(`buyback: ${reasonOf(e)}`);
  process.exitCode = 1;
});
