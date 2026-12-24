import { PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { beforeAll, describe, expect, it } from "vitest";
import { buildBuyBurn, coinsFor, LAMPORTS, simProblem, simulateBuyBurn } from "../../agent/buyback.js";
import { HARVO_MINT } from "../../agent/constants.js";
import { feePayoutIxs, readFeeSplit, readPool, type PoolState } from "../../agent/pumpfees.js";
import { connection } from "../../agent/rpc.js";

// A public wallet with SOL, no wrapped SOL and no $HARVO stands in for the buyback wallet, so its balance shows the real cost. Nothing is signed or sent.
const WALLET = new PublicKey("HEL1USMZKAL2odpNBj2oCjffnFGaYwmbGmyewGv1e2TU");
const c = connection();

describe("the buyback on mainnet", () => {
  let pool: PoolState;
  beforeAll(async () => { pool = await readPool(c, new PublicKey(HARVO_MINT)); });
  it.each([0.05, 0.13, 0.5])("buys and burns for at most %s SOL", async (sol) => {
    const max = BigInt(Math.round(sol * Number(LAMPORTS)));
    const coins = coinsFor(max, pool);
    const b = await buildBuyBurn(c, WALLET, pool, coins, max);
    expect(simProblem(await simulateBuyBurn(c, WALLET, b), WALLET.toBase58(), max, coins)).toBeNull();
  });
  it.each(["a stranger", "one of the split's own wallets"])("pays out a real coin's split fees when %s asks", async (who) => {
    const mint = new PublicKey("AbfLN7d1BdbV13NQv8kP5tHiZr1qKAEs7xMN1U2BvA3U");
    const split = (await readFeeSplit(c, mint))!;
    expect(split.shares.reduce((n, s) => n + s.bps, 0)).toBe(10_000);
    const payer = who === "a stranger" ? WALLET : split.shares[0]!.address;
    const { blockhash } = await c.getLatestBlockhash();
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: feePayoutIxs(payer, mint, split) }).compileToV0Message());
    expect((await c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true })).value.err).toBeNull();
  });
});
