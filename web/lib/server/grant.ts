import "server-only";
import { createApproveCheckedInstruction, createAssociatedTokenAccountIdempotentInstruction, createRevokeInstruction, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction, type Connection } from "@solana/web3.js";
import { ata, tokenProgramFor } from "@agent/build";
import { AGENT_ADDRESS, MEMO_PROGRAM, USDC_MINT } from "@agent/constants";
import { cgClient } from "./clients";
import { MAX_COST_PCT, STANDARD_COST_PCT } from "@agent/limits";
import { settingsHash } from "@agent/hash";
import { encodeGrantMemo } from "@agent/grants";
import { revokeMemo } from "@agent/owners";
import { readTokenAccount } from "@agent/onchain";
import type { CoinSetting, Settings } from "@agent/types";

export interface GrantRequest {
  owner: string;
  coins: Array<{ mint: string; symbol: string; multiple: number; pack?: CoinSetting["pack"]; twinMint?: string; twinDecimals?: number }>;
  thresholdPct: number;
  minLossUsd: number;
  maxCostPct: number;
  country: Settings["country"];
}

export interface Built {
  /** Base64 of an unsigned transaction. The owner is the fee payer. */
  transaction: string;
  settings?: Settings;
  hash?: string;
  maxMoves: Array<{ symbol: string; units: number }>;
}

const memoIx = (owner: PublicKey, text: string) =>
  new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: owner, isSigner: true, isWritable: false }], data: Buffer.from(text) });

async function pack(c: Connection, owner: PublicKey, ixs: TransactionInstruction[]): Promise<string> {
  const { blockhash } = await c.getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
  return Buffer.from(new VersionedTransaction(msg).serialize()).toString("base64");
}

export function validateGrant(r: GrantRequest): void {
  if (!r.coins.length || r.coins.length > 5) throw new Error("Pick between 1 and 5 coins.");
  if (!(r.thresholdPct >= 1 && r.thresholdPct <= 90)) throw new Error("Threshold must be between 1% and 90%.");
  if (!(r.minLossUsd >= 0.5 && r.minLossUsd <= 100000)) throw new Error("Minimum loss must be at least $0.50.");
  if (!(r.maxCostPct > 0 && r.maxCostPct <= MAX_COST_PCT)) throw new Error(`Cost limit must be above 0 and at most ${MAX_COST_PCT}%.`);
  if (r.maxCostPct > STANDARD_COST_PCT && r.coins.some((k) => k.pack === "wait31")) throw new Error(`Cost limit is at most ${STANDARD_COST_PCT}% in the 31-day mode, because that mode trades twice.`);
  for (const k of r.coins) if (!(k.multiple >= 1 && k.multiple <= 3)) throw new Error("Budget must be 1 to 3 times the position.");
}

/** One transaction: a capped permission for each chosen coin plus a memo carrying the settings hash. */
export async function buildGrant(c: Connection, r: GrantRequest): Promise<Built> {
  validateGrant(r);
  const owner = new PublicKey(r.owner);
  const agent = new PublicKey(AGENT_ADDRESS);
  const ixs: TransactionInstruction[] = [];
  const settings: Settings = { owner: r.owner, coins: [], thresholdPct: r.thresholdPct, minLossUsd: r.minLossUsd, maxCostPct: r.maxCostPct, country: r.country };
  const maxMoves: Built["maxMoves"] = [];
  for (const k of r.coins) {
    const mint = new PublicKey(k.mint);
    const program = await tokenProgramFor(c, mint);
    const parsed = (await c.getParsedAccountInfo(mint)).value?.data as { parsed: { info: { decimals: number } } };
    const decimals = parsed.parsed.info.decimals;
    const account = ata(mint, owner, program);
    const { balance } = await readTokenAccount(c, account.toBase58());
    if (balance === 0n) throw new Error(`You hold none of ${k.symbol}.`);
    const budget = BigInt(Math.floor(Number(balance) * k.multiple));
    settings.coins.push({ mint: k.mint, symbol: k.symbol, decimals, ata: account.toBase58(), budget: budget.toString(), pack: k.pack ?? "same", twinMint: k.twinMint, twinDecimals: k.twinDecimals });
    ixs.push(createApproveCheckedInstruction(account, mint, agent, owner, budget, decimals, [], program));
    maxMoves.push({ symbol: k.symbol, units: Number(budget) / 10 ** decimals });
  }
  // The 31-day pack sells into USDC now and buys back later, so it also needs a capped USDC permission.
  const waiting = settings.coins.filter((k) => k.pack === "wait31");
  if (waiting.length) {
    const prices = (await cgClient().tokenPrices(waiting.map((k) => k.mint))).json.data.attributes.token_prices;
    let usd = 0;
    for (const k of waiting) usd += (Number(k.budget) / 10 ** k.decimals) * Number(prices[k.mint] ?? 0);
    if (!(usd > 0)) throw new Error("Could not price these coins right now.");
    const usdc = new PublicKey(USDC_MINT);
    const usdcAta = ata(usdc, owner, TOKEN_PROGRAM_ID);
    ixs.unshift(createAssociatedTokenAccountIdempotentInstruction(owner, usdcAta, owner, usdc, TOKEN_PROGRAM_ID));
    ixs.push(createApproveCheckedInstruction(usdcAta, usdc, agent, owner, BigInt(Math.ceil(usd * 1.1 * 1e6)), 6, [], TOKEN_PROGRAM_ID));
    maxMoves.push({ symbol: "USDC", units: Math.ceil(usd * 1.1 * 100) / 100 });
  }
  const hash = settingsHash(settings);
  ixs.push(memoIx(owner, encodeGrantMemo(settings)));
  return { transaction: await pack(c, owner, ixs), settings, hash, maxMoves };
}

/** One transaction that removes the permission on each token account and writes a memo. */
export async function buildRevoke(c: Connection, ownerAddr: string, mints: string[]): Promise<Built> {
  const owner = new PublicKey(ownerAddr);
  const ixs: TransactionInstruction[] = [];
  for (const m of mints) {
    const mint = new PublicKey(m);
    const program = await tokenProgramFor(c, mint);
    ixs.push(createRevokeInstruction(ata(mint, owner, program), owner, [], program));
  }
  ixs.push(memoIx(owner, revokeMemo(ownerAddr)));
  return { transaction: await pack(c, owner, ixs), maxMoves: [] };
}
