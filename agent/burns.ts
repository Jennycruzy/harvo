import { BUYBACK_MEMO, HARVO_DECIMALS } from "./buyback.js";
import { HARVO_MINT, WSOL_MINT } from "./constants.js";

/** One burn of $HARVO as the chain shows it. */
export interface Burn {
  signature: string;
  at: string | null;
  coins: number;
  /** SOL spent to buy the coins in the same transaction; null for a burn of coins already held. */
  sol: number | null;
}

interface TokenBalance { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string } }
interface ParsedIx { program?: string; parsed?: unknown }
export interface ParsedTx {
  blockTime?: number | null;
  transaction: { message: { accountKeys: Array<{ pubkey: { toString(): string } }>; instructions: ParsedIx[] } };
  meta: { err: unknown; fee: number; preTokenBalances?: TokenBalance[] | null; postTokenBalances?: TokenBalance[] | null; innerInstructions?: Array<{ instructions: ParsedIx[] }> | null } | null;
}

/**
 * Reads the burn `wallet` made in a transaction, or null when it made none. Anyone can send coins to a wallet or copy a
 * memo, so only burns the wallet itself signed for, in a transaction it paid for, are counted.
 */
export function readBurn(signature: string, tx: ParsedTx | null, wallet: string): Burn | null {
  if (!tx?.meta || tx.meta.err || tx.transaction.message.accountKeys[0]?.pubkey.toString() !== wallet) return null;
  const all = [...tx.transaction.message.instructions, ...(tx.meta.innerInstructions ?? []).flatMap((i) => i.instructions)];
  let raw = 0n;
  for (const i of all) {
    const p = i.parsed as { type?: string; info?: { mint?: string; authority?: string; amount?: string; tokenAmount?: { amount: string } } } | undefined;
    if (typeof p !== "object" || (p?.type !== "burn" && p?.type !== "burnChecked") || p.info?.mint !== HARVO_MINT || p.info.authority !== wallet) continue;
    raw += BigInt(p.info.tokenAmount?.amount ?? p.info.amount ?? "0");
  }
  if (raw === 0n) return null;
  const bought = all.some((i) => i.program === "spl-memo" && i.parsed === BUYBACK_MEMO);
  // What the buy paid is what the pool and its fee account gained in SOL.
  const held = (l?: TokenBalance[] | null) => (l ?? []).filter((b) => b.mint === WSOL_MINT && b.owner !== wallet).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
  const spent = Number(held(tx.meta.postTokenBalances) - held(tx.meta.preTokenBalances));
  return { signature, at: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null, coins: Number(raw) / 10 ** HARVO_DECIMALS, sol: bought && spent > 0 ? spent / 1e9 : null };
}
