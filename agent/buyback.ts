import { createAssociatedTokenAccountIdempotentInstruction, createBurnCheckedInstruction, createCloseAccountInstruction, createSyncNativeInstruction, getAssociatedTokenAddressSync, NATIVE_MINT, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { AGENT_ADDRESS, HARVO_CREATOR, HARVO_MINT, MEMO_PROGRAM } from "./constants.js";
import { buyExactIx, feePayoutIxs, readFeeSplit, readPool, type PoolState } from "./pumpfees.js";
import { sendChecked } from "./send.js";

/**
 * Buys $HARVO with the SOL the buyback wallet holds and burns exactly what it bought in the same transaction, straight
 * from the coin's own pool. The wallet is used for nothing else and is not the agent's.
 */
export const LAMPORTS = 1_000_000_000n;
export const BUYBACK = {
  /** Kept back for network fees and the token account. */
  reserve: LAMPORTS / 50n,
  /** Below this a buy is not worth its fees; the SOL waits for more. */
  min: LAMPORTS / 20n,
  /** The most one run spends. */
  max: LAMPORTS / 2n,
  /** Room for the pool's fees and for the price moving before the buy lands, in hundredths of a percent. What is not needed comes back. */
  roomBps: 180n,
  /** The most the buy may cost against the pool price, fees included. */
  maxImpactPct: 2.5,
  /** The most the price paid may sit above CoinGecko's. */
  maxAbovePct: 5,
  /** Network fee and account rent a buy may cost on top of the amount spent. */
  maxExtra: LAMPORTS / 250n,
} as const;
export const HARVO_DECIMALS = 6;
export const BUYBACK_MEMO = "harvo buyback and burn";

/** What to spend from this balance: everything above the reserve up to the cap, or nothing while it is too little. */
export function spendFrom(balance: bigint): bigint {
  const free = balance - BUYBACK.reserve;
  return free < BUYBACK.min ? 0n : free > BUYBACK.max ? BUYBACK.max : free;
}

/** Coins to ask for so that `maxSol` surely covers them with their fees. */
export function coinsFor(maxSol: bigint, p: Pick<PoolState, "coinReserve" | "solReserve">): bigint {
  const net = (maxSol * (10_000n - BUYBACK.roomBps)) / 10_000n;
  return p.solReserve > 0n && net > 0n ? (p.coinReserve * net) / (p.solReserve + net) : 0n;
}

/** Why a buy at up to `maxSol` is refused, or null when it is fine. The worst price it could pay is the one judged. */
export function priceProblem(maxSol: bigint, coins: bigint, p: Pick<PoolState, "coinReserve" | "solReserve">, solUsd: number, coinUsd: number): string | null {
  if (!(solUsd > 0) || !(coinUsd > 0)) return "CoinGecko has no price to compare with";
  if (coins <= 0n || p.coinReserve <= 0n) return "the pool gives nothing back";
  const each = Number(maxSol) / Number(coins);
  const cost = (each / (Number(p.solReserve) / Number(p.coinReserve)) - 1) * 100;
  if (!(cost <= BUYBACK.maxImpactPct)) return `the buy could cost ${cost.toFixed(2)}% against the pool price`;
  const above = (((each * 10 ** HARVO_DECIMALS) / 1e9) * solUsd / coinUsd - 1) * 100;
  if (!(above <= BUYBACK.maxAbovePct)) return `the price is ${above.toFixed(1)}% above CoinGecko's`;
  return null;
}

export interface BuyBurn {
  tx: VersionedTransaction;
  /** Coins bought, all of them burned. */
  coins: bigint;
  maxSol: bigint;
}

/** The unsigned transaction: buy exactly `coins`, burn them, take the unused SOL back. Nothing else is in it. */
export async function buildBuyBurn(c: Connection, wallet: PublicKey, pool: PoolState, coins: bigint, maxSol: bigint): Promise<BuyBurn> {
  const mint = new PublicKey(HARVO_MINT);
  const own = getAssociatedTokenAddressSync(mint, wallet, false, TOKEN_2022_PROGRAM_ID);
  const wsol = getAssociatedTokenAddressSync(NATIVE_MINT, wallet);
  const instructions = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 250_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100_000 }),
    createAssociatedTokenAccountIdempotentInstruction(wallet, own, wallet, mint, TOKEN_2022_PROGRAM_ID),
    createAssociatedTokenAccountIdempotentInstruction(wallet, wsol, wallet, NATIVE_MINT),
    SystemProgram.transfer({ fromPubkey: wallet, toPubkey: wsol, lamports: maxSol }),
    createSyncNativeInstruction(wsol),
    buyExactIx(wallet, mint, pool, coins, maxSol, TOKEN_2022_PROGRAM_ID),
    createBurnCheckedInstruction(own, mint, wallet, coins, HARVO_DECIMALS, [], TOKEN_2022_PROGRAM_ID),
    createCloseAccountInstruction(wsol, wallet, wallet),
    new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: wallet, isSigner: true, isWritable: false }], data: Buffer.from(BUYBACK_MEMO) }),
  ];
  const { blockhash } = await c.getLatestBlockhash("confirmed");
  return { tx: new VersionedTransaction(new TransactionMessage({ payerKey: wallet, recentBlockhash: blockhash, instructions }).compileToV0Message()), coins, maxSol };
}

export interface SimResult { err: unknown; supplyBefore: bigint; supplyAfter: bigint; solBefore: bigint; solAfter: bigint; signers: string[] }

/** Runs the transaction on a copy of the chain. Nothing is sent. */
export async function simulateBuyBurn(c: Connection, wallet: PublicKey, b: BuyBurn): Promise<SimResult> {
  const mint = new PublicKey(HARVO_MINT);
  const [m, w] = await c.getMultipleAccountsInfo([mint, wallet]);
  const r = await c.simulateTransaction(b.tx, { sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: "base64", addresses: [HARVO_MINT, wallet.toBase58()] } });
  const [ma, wa] = r.value.accounts ?? [];
  const message = b.tx.message;
  return {
    err: r.value.err ?? (ma && wa && m && w ? null : "the simulation returned no accounts"),
    supplyBefore: m ? m.data.readBigUInt64LE(36) : 0n,
    supplyAfter: ma ? Buffer.from(ma.data[0]!, "base64").readBigUInt64LE(36) : 0n,
    solBefore: BigInt(w?.lamports ?? 0), solAfter: BigInt(wa?.lamports ?? 0),
    signers: message.staticAccountKeys.slice(0, message.header.numRequiredSignatures).map((k) => k.toBase58()),
  };
}

/** What is wrong with a simulated buy, or null. The burn must happen in full and the wallet may pay no more than planned. */
export function simProblem(s: SimResult, wallet: string, spend: bigint, burn: bigint): string | null {
  if (s.err) return `the simulation failed: ${JSON.stringify(s.err)}`;
  if (s.signers.length !== 1 || s.signers[0] !== wallet) return "the transaction asks for another signer";
  if (s.supplyBefore - s.supplyAfter !== burn) return "the supply does not fall by the amount burned";
  if (s.solBefore - s.solAfter > spend + BUYBACK.maxExtra) return "the wallet would pay more than planned";
  return null;
}

/** The buyback burns every $HARVO in its wallet, so it only runs on a wallet that is nobody's. */
export function walletProblem(wallet: string): string | null {
  return wallet === HARVO_CREATOR || wallet === AGENT_ADDRESS ? "this wallet is used for something else; the buyback needs its own" : null;
}

export interface BuybackResult {
  paidOut: string | null;
  bought: { signature: string; status: string; solAtMost: string; burned: string } | null;
  said: string;
  /** Something needs a person: the run ends as failed, so it shows on the server. */
  failed: boolean;
}

/** One run: pay out the creator fees when the coin has a fee split, then buy and burn with what is there. */
export async function runBuyback(o: { connection: Connection; wallet: PublicKey; key: Keypair | null; prices: () => Promise<{ solUsd: number; coinUsd: number }> }): Promise<BuybackResult> {
  const { connection: c, wallet, key } = o;
  const out: BuybackResult = { paidOut: null, bought: null, said: "", failed: false };
  const say = (text: string, failed = false): BuybackResult => {
    out.said = `${out.said} ${text}`.trim();
    out.failed ||= failed;
    return out;
  };
  const wrong = walletProblem(wallet.toBase58());
  if (wrong) throw new Error(wrong);
  if (key && !key.publicKey.equals(wallet)) throw new Error("the key does not belong to the buyback wallet");
  const mint = new PublicKey(HARVO_MINT);
  // A payout that fails is reported, and never stops the buy that follows.
  try {
    const split = await readFeeSplit(c, mint);
    if (split && split.waiting >= BUYBACK.min) {
      const { blockhash } = await c.getLatestBlockhash("confirmed");
      const tx = new VersionedTransaction(new TransactionMessage({ payerKey: wallet, recentBlockhash: blockhash, instructions: feePayoutIxs(wallet, mint, split) }).compileToV0Message());
      const sim = await c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
      if (sim.value.err) say(`The fee payout did not pass its simulation: ${JSON.stringify(sim.value.err)}.`, true);
      else if (key) out.paidOut = (await sendChecked(c, key, tx)).signature;
    }
  } catch (e) {
    say(`The fee payout failed: ${(e as Error).message.split("\n")[0]!.replace(/https?:\S+/g, "(address)")}.`, true);
  }
  let maxSol = spendFrom(BigInt(await c.getBalance(wallet, "confirmed")));
  if (maxSol === 0n) return say("Not enough SOL for a buy yet.");
  const { solUsd, coinUsd } = await o.prices();
  const pool = await readPool(c, mint);
  let coins = 0n;
  let problem: string | null = null;
  // A thin pool gets a smaller buy rather than a bad price.
  for (; maxSol >= BUYBACK.min; maxSol /= 2n) {
    coins = coinsFor(maxSol, pool);
    problem = priceProblem(maxSol, coins, pool, solUsd, coinUsd);
    if (!problem) break;
  }
  if (problem) return say(`No buy: ${problem}.`);
  const b = await buildBuyBurn(c, wallet, pool, coins, maxSol);
  const bad = simProblem(await simulateBuyBurn(c, wallet, b), wallet.toBase58(), maxSol, coins);
  if (bad) return say(`No buy: ${bad}.`, true);
  if (!key) return say(`Would spend at most ${Number(maxSol) / 1e9} SOL and burn ${Number(coins) / 10 ** HARVO_DECIMALS} HARVO. Nothing was sent.`);
  const sent = await sendChecked(c, key, b.tx);
  out.bought = { ...sent, solAtMost: maxSol.toString(), burned: coins.toString() };
  return say(sent.status === "CONFIRMED" ? "Bought and burned." : "Sent, not confirmed yet.");
}
