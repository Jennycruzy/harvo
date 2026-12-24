import { createAssociatedTokenAccountIdempotentInstruction, createBurnCheckedInstruction, createCloseAccountInstruction, createSyncNativeInstruction, getAssociatedTokenAddressSync, NATIVE_MINT, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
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
  /** The most a fee payout may cost the wallet: the network fee and the rent of one account. */
  maxPayoutCost: (LAMPORTS * 3n) / 1000n,
  /** The buyback wallet's part of the creator fees, in hundredths of a percent. */
  shareBps: 5000,
} as const;
export const HARVO_DECIMALS = 6;
export const BUYBACK_MEMO = "harvo buyback and burn";

/** The first line of an error. An address with a key in it can sit inside a network error, so links are left out. */
export const reasonOf = (e: unknown): string => ((e as Error)?.message || (e as Error)?.name || "unknown error").split("\n")[0]!.replace(/https?:\S+/g, "(address)");

/** What to spend from this balance: everything above the reserve up to the cap, or nothing while it is too little. */
export function spendFrom(balance: bigint, cap: bigint = BUYBACK.max): bigint {
  const free = balance - BUYBACK.reserve;
  const most = cap < BUYBACK.max ? cap : BUYBACK.max;
  return free < BUYBACK.min || most < BUYBACK.min ? 0n : free > most ? most : free;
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

/** The buyback spends all the SOL its wallet gets, so it only runs on a wallet that is nobody's. */
export function walletProblem(wallet: string): string | null {
  return wallet === HARVO_CREATOR || wallet === AGENT_ADDRESS ? "this wallet is used for something else; the buyback needs its own" : null;
}

/** What is wrong with the fee split on chain, or null. It cannot be changed once set, so it is checked at every run. */
export function splitProblem(shares: Array<{ address: PublicKey; bps: number }>, wallet: string): string | null {
  const bps = shares.filter((s) => s.address.toBase58() === wallet).reduce((n, s) => n + s.bps, 0);
  return bps === BUYBACK.shareBps ? null : `the fee split gives this wallet ${bps / 100}%, not ${BUYBACK.shareBps / 100}%`;
}

export interface BuybackResult {
  /** The coin has a fee split that names this wallet for its half. */
  split: boolean;
  /** The burn sent, landed or not; the burns page checks it on chain. */
  sent: string | null;
  /** There was enough SOL to buy, and no buy was made. */
  held: boolean;
  paidOut: string | null;
  bought: { signature: string; status: string; solAtMost: string; burned: string } | null;
  said: string;
  /** Something needs a person: the run ends as failed, so it shows on the server. */
  failed: boolean;
}

/** One run: pay out the creator fees when the coin has a fee split, then buy and burn with what is there. */
export async function runBuyback(o: { connection: Connection; wallet: PublicKey; key: Keypair | null; cap?: bigint; beforeSend?: (signature: string) => void; prices: () => Promise<{ solUsd: number; coinUsd: number }> }): Promise<BuybackResult> {
  const { connection: c, wallet, key } = o;
  const out: BuybackResult = { split: false, sent: null, held: false, paidOut: null, bought: null, said: "", failed: false };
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
    const wrongSplit = split ? splitProblem(split.shares, wallet.toBase58()) : null;
    out.split = Boolean(split) && !wrongSplit;
    if (wrongSplit) say(`No payout: ${wrongSplit}.`, true);
    else if (split && split.waiting >= BUYBACK.min) {
      const { blockhash } = await c.getLatestBlockhash("confirmed");
      const tx = new VersionedTransaction(new TransactionMessage({ payerKey: wallet, recentBlockhash: blockhash, instructions: feePayoutIxs(wallet, mint, split) }).compileToV0Message());
      const before = BigInt(await c.getBalance(wallet, "confirmed"));
      const sim = await c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: "base64", addresses: [wallet.toBase58()] } });
      const after = sim.value.accounts?.[0]?.lamports;
      if (sim.value.err) say(`The fee payout did not pass its simulation: ${JSON.stringify(sim.value.err)}.`, true);
      else if (after === undefined || before - BigInt(after) > BUYBACK.maxPayoutCost) say("The fee payout would cost this wallet more than it should.", true);
      else if (key) out.paidOut = (await sendChecked(c, key, tx)).signature;
    }
  } catch (e) {
    say(`The fee payout failed: ${reasonOf(e)}.`, true);
  }
  let maxSol = spendFrom(BigInt(await c.getBalance(wallet, "confirmed")), o.cap);
  if (maxSol === 0n) return say(o.cap !== undefined && o.cap < BUYBACK.min ? "The limit for one run is below the smallest buy." : "Not enough SOL for a buy yet.");
  out.held = true;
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
  // Its signature is written down before it goes out, so a run that is cut off cannot lose a burn from the list.
  b.tx.sign([key]);
  out.sent = bs58.encode(b.tx.signatures[0]!);
  o.beforeSend?.(out.sent);
  let sent: Awaited<ReturnType<typeof sendChecked>>;
  try {
    sent = await sendChecked(c, key, b.tx);
  } catch (e) {
    return say(`The buy was not confirmed: ${reasonOf(e)}.`, true);
  }
  out.held = sent.status !== "CONFIRMED";
  out.bought = { ...sent, solAtMost: maxSol.toString(), burned: coins.toString() };
  return say(sent.status === "CONFIRMED" ? "Bought and burned." : "Sent, not confirmed yet.");
}
