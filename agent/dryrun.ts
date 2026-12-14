import type { Connection } from "@solana/web3.js";
import type { CgClient } from "./cg.js";
import { AGENT_ADDRESS } from "./constants.js";
import { screen, sentenceFor, type Numbers } from "./decide.js";
import { prepareHarvest } from "./harvest.js";
import { readTokenAccount } from "./onchain.js";
import type { CoinRecord } from "./record.js";
import type { CgRef, Settings } from "./types.js";
import { writeReason, type Reason, type ReasonOptions } from "./reason.js";
import { portfolio, type Portfolio, type PortfolioRow } from "./portfolio.js";

export interface DryRunTry {
  symbol: string;
  mint: string;
  code: string;
  sentence: string;
}

export interface DryRunResult {
  simulated: true;
  wallet: string;
  portfolio: Portfolio;
  /** The first coin whose simulation passes every check; when none does, the biggest loss that was tried. */
  picked: PortfolioRow | null;
  /** True only when the picked coin passed every check. */
  canHarvest: boolean;
  /** Every coin that was simulated, in loss order. */
  tried: DryRunTry[];
  outcome: { code: string; sentence: string; numbers: Numbers } | null;
  /** Plain-English reason for the result, written after it was decided. */
  reason: Reason | null;
  harvest: Pick<CoinRecord, "quote" | "checks" | "sim" | "before" | "after"> | null;
  refs: CgRef[];
  at: string;
}

/** How many coins are simulated before the walk stops, to keep the page fast. */
export const MAX_DRY_RUN_COINS = 4;

type CoinResult = Pick<DryRunResult, "outcome" | "harvest">;

async function simulateCoin(c: Connection, cg: CgClient, pf: Portfolio, picked: PortfolioRow): Promise<CoinResult> {
  const settings: Settings = { owner: pf.wallet, coins: [], thresholdPct: 5, minLossUsd: 0.5, maxCostPct: 1, country: "US" };
  const coin = { mint: picked.mint, symbol: picked.symbol, decimals: picked.decimals, ata: picked.ata, budget: picked.balanceRaw, pack: "same" as const };
  settings.coins.push(coin);
  const onchain = await readTokenAccount(c, picked.ata);
  const balance = onchain.balance;
  const sol = (await cg.solUsd()).json.solana.usd;
  const s = screen({
    settings,
    coin,
    agent: AGENT_ADDRESS,
    // The real flow signs the permission first. Here the permission is placed inside the simulated transaction.
    onchain: { delegate: AGENT_ADDRESS, delegatedAmount: balance, balance },
    cg: { avgCostUsd: picked.avgCostUsd, priceUsd: picked.priceUsd, info: parseInfo(await cg.tokenInfo(picked.mint)), poolReserveUsd: picked.poolReserveUsd },
    harvestedToday: false,
    spentRaw: 0n,
  });
  if (!s.proceed) return { outcome: { code: s.code, sentence: s.sentence, numbers: s.numbers }, harvest: null };

  const attempt = await prepareHarvest({
    connection: c, owner: pf.wallet, coin, settings, amountRaw: s.amountRaw, priceUsd: picked.priceUsd, twinPriceUsd: null,
    solUsd: sol, poolReserveUsd: picked.poolReserveUsd!, withApprove: true, memo: "harvo dry run",
  });
  const harvest = { quote: attempt.partial.quote, checks: attempt.partial.checks, sim: attempt.partial.sim, before: attempt.partial.before, after: attempt.partial.after };
  const code = attempt.ok ? "WOULD_HARVEST" : attempt.code;
  return { outcome: { code, sentence: sentenceFor(code), numbers: s.numbers }, harvest };
}

/**
 * Read any wallet, walk its eligible coins from the biggest loss down and simulate the real transaction
 * for each, stopping at the first that passes every check. Nothing is sent.
 */
export async function dryRun(c: Connection, cg: CgClient, wallet: string, onlyMint?: string, explain?: ReasonOptions): Promise<DryRunResult> {
  const r = await walk(c, cg, wallet, onlyMint);
  return { ...r, reason: await reasonFor(r, explain) };
}

async function reasonFor(r: Omit<DryRunResult, "reason">, explain?: ReasonOptions): Promise<Reason | null> {
  if (!r.picked || !r.outcome) return null;
  const others = r.tried.filter((t) => t.mint !== r.picked!.mint).map((t) => `${t.symbol} was tried first and stopped: ${t.sentence}`);
  const extra = [...others, r.canHarvest ? "This is the biggest loss whose simulation passes every check." : "None of the coins that were tried can be harvested right now."];
  const numbers = { ...r.outcome.numbers, lossPct: r.picked.lossPct, poolReserveUsd: r.picked.poolReserveUsd ?? undefined };
  return writeReason({ symbol: r.picked.symbol, code: r.outcome.code as never, sentence: r.outcome.sentence, numbers, quote: r.harvest?.quote, checks: r.harvest?.checks }, explain, extra);
}

async function walk(c: Connection, cg: CgClient, wallet: string, onlyMint?: string): Promise<Omit<DryRunResult, "reason">> {
  const pf = await portfolio(c, cg, wallet);
  const base = { simulated: true as const, wallet: pf.wallet, portfolio: pf, at: new Date().toISOString() };
  const queue = pf.rows.filter((r) => r.eligible && (!onlyMint || r.mint === onlyMint)).slice(0, MAX_DRY_RUN_COINS);
  const tried: DryRunTry[] = [];
  let first: { row: PortfolioRow; res: CoinResult } | null = null;
  for (const row of queue) {
    let res: CoinResult;
    try {
      res = await simulateCoin(c, cg, pf, row);
    } catch {
      res = { outcome: { code: "FAILED_RPC", sentence: sentenceFor("FAILED_RPC"), numbers: {} }, harvest: null };
    }
    tried.push({ symbol: row.symbol, mint: row.mint, code: res.outcome!.code, sentence: res.outcome!.sentence });
    if (res.outcome!.code === "WOULD_HARVEST") return { ...base, picked: row, canHarvest: true, tried, ...res, refs: cg.refs };
    first ??= { row, res };
  }
  if (!first) return { ...base, picked: null, canHarvest: false, tried, outcome: null, harvest: null, refs: cg.refs };
  return { ...base, picked: first.row, canHarvest: false, tried, ...first.res, refs: cg.refs };
}

import { parseTokenInfo } from "./cg.js";
function parseInfo(r: Awaited<ReturnType<CgClient["tokenInfo"]>>) {
  return parseTokenInfo(r.json);
}

/** Plain words for the dry run result when no tried coin can be harvested. */
export function noneCanHarvest(tried: DryRunTry[]): string {
  return `None of these coins can be harvested right now. ${tried.map((t) => `${t.symbol}: ${t.sentence}`).join(" ")}`;
}
