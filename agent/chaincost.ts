import { PublicKey, type Connection, type ParsedTransactionWithMeta } from "@solana/web3.js";
import type { CgClient } from "./cg.js";
import { USDC_MINT, WSOL_MINT } from "./constants.js";
import type { Trade } from "./cost.js";
import type { CgRef } from "./types.js";

const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const STABLES = new Set([USDC_MINT, USDT_MINT]);

/** What one transaction did to the owner's holding of one coin, and what the owner paid for it. */
export interface OwnerSwap {
  time: number;
  tx: string;
  /** Units of the coin gained (positive) or lost (negative). */
  units: number;
  /** SOL the owner gave up in the transaction, fee excluded. Negative means the owner received SOL. */
  solSpent: number;
  /** Stablecoin (USDC, USDT) the owner gave up, in dollars. */
  stableSpent: number;
}

const uiAmount = (b: { uiTokenAmount: { uiAmountString?: string | null; uiAmount?: number | null } }): number =>
  Number(b.uiTokenAmount.uiAmountString ?? b.uiTokenAmount.uiAmount ?? 0);

/** Reads the owner's balance changes out of a parsed transaction. Returns null when the coin did not move. */
export function swapFromTx(tx: ParsedTransactionWithMeta, owner: string, mint: string): OwnerSwap | null {
  const meta = tx.meta;
  if (!meta || meta.err || tx.blockTime == null) return null;
  const sum = (list: typeof meta.preTokenBalances, m: (x: string) => boolean) =>
    (list ?? []).filter((b) => b.owner === owner && m(b.mint)).reduce((s, b) => s + uiAmount(b), 0);
  const delta = (m: (x: string) => boolean) => sum(meta.postTokenBalances, m) - sum(meta.preTokenBalances, m);

  const units = delta((x) => x === mint);
  if (units === 0) return null;
  const keys = tx.transaction.message.accountKeys;
  const idx = keys.findIndex((k) => k.pubkey.toBase58() === owner);
  let lamports = 0;
  if (idx >= 0) {
    lamports = meta.postBalances[idx]! - meta.preBalances[idx]!;
    if (idx === 0) lamports += meta.fee;
  }
  // SOL that only funds the owner's own token accounts (rent for a new account) is not the price of the coin.
  const ownIdx = new Set((meta.postTokenBalances ?? []).filter((b) => b.owner === owner).map((b) => b.accountIndex));
  let funded = 0;
  for (const i of ownIdx) funded += Math.max((meta.postBalances[i] ?? 0) - (meta.preBalances[i] ?? 0), 0);
  const solDelta = (lamports + funded) / 1e9 + delta((x) => x === WSOL_MINT);
  return { time: tx.blockTime, tx: tx.transaction.signatures[0]!, units, solSpent: -solDelta, stableSpent: 0 - delta((x) => STABLES.has(x)) || 0 };
}

/** Nearest price point to a time, from CoinGecko's [ms, price] pairs. */
export function nearestPrice(points: Array<[number, number]>, timeSec: number): number | null {
  let best: [number, number] | null = null;
  for (const p of points) if (!best || Math.abs(p[0] - timeSec * 1000) < Math.abs(best[0] - timeSec * 1000)) best = p;
  return best ? best[1] : null;
}

/** Turns swaps into the trade shape the average-cost walk uses. Buys without a priced spend are left out. */
export function tradesFromSwaps(swaps: OwnerSwap[], mint: string, solUsdAt: (t: number) => number | null): Trade[] {
  const out: Trade[] = [];
  for (const s of swaps) {
    const time = new Date(s.time * 1000).toISOString();
    if (s.units < 0) {
      out.push({ time, tx: s.tx, fromMint: mint, toMint: "PROCEEDS", fromAmount: -s.units, toAmount: 0, priceFromUsd: 0, priceToUsd: 0 });
      continue;
    }
    const solPrice = s.solSpent > 0 ? solUsdAt(s.time) : 0;
    if (solPrice === null) continue;
    const spentUsd = Math.max(s.solSpent, 0) * solPrice + Math.max(s.stableSpent, 0);
    if (!(spentUsd > 0)) continue;
    out.push({ time, tx: s.tx, fromMint: "SPENT", toMint: mint, fromAmount: spentUsd, toAmount: s.units, priceFromUsd: 1, priceToUsd: spentUsd / s.units });
  }
  return out;
}

/**
 * The wallet's own swaps of one coin, read from the chain and priced with CoinGecko:
 * SOL at the block time from the SOL price history, stablecoins at one dollar.
 */
export async function chainTrades(c: Connection, cg: CgClient, owner: string, tokenAccount: string, mint: string, refsOut: CgRef[], maxTx = 60): Promise<Trade[]> {
  const sigs = await c.getSignaturesForAddress(new PublicKey(tokenAccount), { limit: maxTx }, "confirmed");
  const swaps: OwnerSwap[] = [];
  for (const s of sigs) {
    if (s.err) continue;
    const tx = await c.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 1, commitment: "confirmed" });
    const sw = tx ? swapFromTx(tx, owner, mint) : null;
    if (sw) swaps.push(sw);
  }
  if (!swaps.length) return [];
  const from = Math.min(...swaps.map((x) => x.time)) - 3600;
  const to = Math.max(...swaps.map((x) => x.time)) + 3600;
  let points: Array<[number, number]> = [];
  if (swaps.some((x) => x.units > 0 && x.solSpent > 0)) {
    const r = await cg.solPriceRange(from, to);
    points = r.json.prices;
    refsOut.push(r.ref);
  }
  return tradesFromSwaps(swaps, mint, (t) => nearestPrice(points, t));
}
