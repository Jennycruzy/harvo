import { PublicKey, type Connection } from "@solana/web3.js";
import { ata } from "./build.js";
import { parseTokenInfo, topPool, type CgClient } from "./cg.js";
import { LIMITS } from "./constants.js";
import type { CostReset, ResetLookup } from "./costreset.js";
import { fillAuthorities, safetyFailure, safetyNote, sellableValueUsd } from "./decide.js";
import { readMintExtensions, readTokenAccount } from "./onchain.js";
import type { CgRef } from "./types.js";

export interface PortfolioRow {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  units: number;
  balanceRaw: string;
  ata: string;
  tokenProgram: string;
  priceUsd: number;
  valueUsd: number;
  avgCostUsd: number;
  lossUsd: number;
  lossPct: number;
  /** Set when a landed harvest changed the cost: the cost above is the reset one, not CoinGecko's. */
  costReset: Pick<CostReset, "run" | "slot" | "tx"> | null;
  eligible: boolean;
  reason: string | null;
  note: string | null;
  poolReserveUsd: number | null;
}

/** A coin whose cost a landed harvest reset, listed even when the coin is no longer below cost. */
export interface CostResetNote {
  symbol: string;
  mint: string;
  avgCostUsd: number;
  run: number;
  slot: string;
}

export interface Portfolio {
  wallet: string;
  /** Coins in this wallet whose cost was reset by a harvest. */
  costResets: CostResetNote[];
  rows: PortfolioRow[];
  belowCostCount: number;
  /** Coins below cost by any amount, including those down by less than the minimum listed loss. */
  belowCostAll: number;
  totalLossUsd: number;
  refs: CgRef[];
}

export class BadAddress extends Error {}

export function parseWallet(addr: string): PublicKey {
  try {
    const k = new PublicKey(addr.trim());
    if (k.toBase58() !== addr.trim()) throw new Error();
    return k;
  } catch {
    throw new BadAddress("That is not a Solana address.");
  }
}

/** Coins below cost in a wallet, with the loss from CoinGecko's average cost, and whether each could be harvested. */
export async function portfolio(c: Connection, cg: CgClient, walletAddr: string, maxRows = 8, resets?: ResetLookup): Promise<Portfolio> {
  const wallet = parseWallet(walletAddr);
  const [bal, pnl] = await Promise.all([cg.walletBalances(wallet.toBase58()), cg.walletPnl(wallet.toBase58())]);
  const avg = new Map(pnl.json.data.attributes.token_stats.map((t) => [t.address, t.average_buy_price_usd != null ? Number(t.average_buy_price_usd) : null]));

  const costResets: CostResetNote[] = [];
  const priced = bal.json.data.attributes.balances
    .filter((b) => b.token_type === "spl" && b.price_usd != null && b.value_usd != null)
    .map((b) => {
      const price = Number(b.price_usd);
      const cgCost = avg.get(b.address) ?? null;
      // A harvest that landed set a new cost for these coins; CoinGecko's average does not know about it.
      const reset = resets?.(b.address, b.decimals, cgCost) ?? null;
      const cost = reset ? reset.avgCostUsd : cgCost;
      if (reset) costResets.push({ symbol: b.symbol, mint: b.address, avgCostUsd: reset.avgCostUsd, run: reset.run, slot: reset.slot });
      const units = Number(b.balance_raw) / 10 ** b.decimals;
      return { b, price, cost, reset, units, lossUsd: cost != null && cost > price ? units * (cost - price) : 0 };
    })
    .filter((x) => x.cost != null && x.lossUsd > 0);
  const candidates = priced
    .filter((x) => x.lossUsd >= LIMITS.minListedLossUsd)
    .sort((a, b) => b.lossUsd - a.lossUsd);

  // Each coin's checks are independent, so run them side by side instead of one after the other.
  const rows: PortfolioRow[] = await Promise.all(candidates.slice(0, maxRows).map(async (x): Promise<PortfolioRow> => {
    let eligible = false;
    let reason: string | null = null;
    let note: string | null = null;
    let reserve: number | null = null;
    let program = "";
    try {
      const [info, pools, ext] = await Promise.all([cg.tokenInfo(x.b.address), cg.tokenPools(x.b.address), readMintExtensions(c, x.b.address)]);
      reserve = topPool(pools.json)?.reserveUsd ?? null;
      program = ext.program;
      const parsedInfo = fillAuthorities(parseTokenInfo(info.json), ext);
      const fail = safetyFailure(parsedInfo, reserve, sellableValueUsd(Number(x.b.value_usd), reserve));
      note = safetyNote(parsedInfo, reserve);
      if (ext.unsupported.length) reason = "This token type is not supported.";
      else if (fail) reason = `CoinGecko's token check did not pass: ${fail}.`;
      else eligible = true;
    } catch {
      reason = "Could not check this coin right now.";
    }
    const mint = new PublicKey(x.b.address);
    return {
      mint: x.b.address,
      symbol: x.b.symbol,
      name: x.b.name,
      decimals: x.b.decimals,
      units: x.units,
      balanceRaw: x.b.balance_raw,
      ata: program ? ata(mint, wallet, new PublicKey(program)).toBase58() : "",
      tokenProgram: program,
      priceUsd: x.price,
      valueUsd: Number(x.b.value_usd),
      avgCostUsd: x.cost!,
      lossUsd: Number(x.lossUsd.toFixed(2)),
      lossPct: Number((((x.cost! - x.price) / x.cost!) * 100).toFixed(1)),
      costReset: x.reset ? { run: x.reset.run, slot: x.reset.slot, tx: x.reset.tx } : null,
      eligible,
      reason,
      note,
      poolReserveUsd: reserve,
    };
  }));

  return {
    wallet: wallet.toBase58(),
    costResets,
    rows,
    belowCostCount: candidates.length,
    belowCostAll: priced.length,
    totalLossUsd: Number(candidates.reduce((s, x) => s + x.lossUsd, 0).toFixed(2)),
    refs: cg.refs.filter((r) => /pnl|balances/.test(r.endpoint)),
  };
}

export { readTokenAccount };
