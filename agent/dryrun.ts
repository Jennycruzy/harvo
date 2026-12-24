import type { Connection } from "@solana/web3.js";
import type { CgClient } from "./cg.js";
import { AGENT_ADDRESS } from "./constants.js";
import { screen, sentenceFor, type Numbers } from "./decide.js";
import { prepareHarvest } from "./harvest.js";
import { limitNeeded, MAX_COST_PCT, STANDARD_COST_PCT } from "./limits.js";
import { readTokenAccount, withChainAuthorities } from "./onchain.js";
import type { CoinRecord } from "./record.js";
import type { CgRef, Settings } from "./types.js";
import { dipWindow, rangeText, type DipWindow } from "./dip.js";
import { findSimilar, type Rejected, type Similar } from "./similar.js";
import { topPool } from "./cg.js";
import { writeReason, type Reason, type ReasonOptions } from "./reason.js";
import { pctText } from "./pct.js";
import { portfolio, type Portfolio, type PortfolioRow } from "./portfolio.js";
import type { ResetLookup } from "./costreset.js";

export interface DryRunSteps {
  /** Best similar coin (same CoinGecko category, passing the token check, deepest pool). Null when none was found or it could not be read. */
  similar: { pick: Similar | null; refs: CgRef[]; error?: string; categories?: string[]; /** The coin's own CoinGecko category names. */ own?: string[]; /** The three deepest coins that were looked at and set aside, with the check that stopped each. */ rejected?: Rejected[] } | null;
  /** The dip in the last 24 hours and the typical daily range, from CoinGecko hourly candles. */
  dip: { window: DipWindow; pool: string; refs: CgRef[]; error?: string } | null;
}

export interface CostView {
  pct: number;
  usd: number;
  /** The most it could cost once slippage is counted. */
  worstPct: number;
  /** The smallest cost limit that lets it through, or null when it is above the highest one. */
  limitPct: number | null;
  soldUsd: number;
  lossUsd: number;
}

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
  /** Two read-only steps shown for the picked coin: the similar coin it could be swapped for, and the recent dip. */
  steps: DryRunSteps;
  /** Plain-English reason for the result, written after it was decided. */
  reason: Reason | null;
  /** What the round trip costs and the cost limit it needs. Null when there was no quote. */
  cost?: CostView | null;
  harvest: Pick<CoinRecord, "quote" | "checks" | "sim" | "before" | "after"> | null;
  refs: CgRef[];
  at: string;
}

/** How many coins are simulated before the walk stops, to keep the page fast. */
export const MAX_DRY_RUN_COINS = 4;

type CoinResult = Pick<DryRunResult, "outcome" | "harvest" | "cost">;

/** Called as each step of the dry run starts, in plain words, so a page can show progress. */
export type OnStep = (message: string) => void;

async function simulateCoin(c: Connection, cg: CgClient, pf: Portfolio, picked: PortfolioRow, onStep: OnStep = () => {}, maxCostPct = STANDARD_COST_PCT): Promise<CoinResult> {
  onStep(`${picked.symbol}: reading its price and your cost from CoinGecko`);
  const settings: Settings = { owner: pf.wallet, coins: [], thresholdPct: 5, minLossUsd: 0.5, maxCostPct, country: "US" };
  const coin = { mint: picked.mint, symbol: picked.symbol, decimals: picked.decimals, ata: picked.ata, budget: picked.balanceRaw, pack: "same" as const };
  settings.coins.push(coin);
  const onchain = await readTokenAccount(c, picked.ata);
  const balance = onchain.balance;
  const sol = (await cg.solUsd()).json.solana.usd;
  const { info } = await withChainAuthorities(c, picked.mint, parseInfo(await cg.tokenInfo(picked.mint)));
  const s = screen({
    settings,
    coin,
    agent: AGENT_ADDRESS,
    // The real flow signs the permission first. Here the permission is placed inside the simulated transaction.
    onchain: { delegate: AGENT_ADDRESS, delegatedAmount: balance, balance },
    cg: { avgCostUsd: picked.avgCostUsd, priceUsd: picked.priceUsd, info, poolReserveUsd: picked.poolReserveUsd },
    harvestedToday: false,
    spentRaw: 0n,
  });
  if (!s.proceed) return { outcome: { code: s.code, sentence: s.sentence, numbers: s.numbers }, harvest: null };

  onStep(`${picked.symbol}: getting the swap route, then simulating the sell and buy back on mainnet and running the 7 checks`);
  const attempt = await prepareHarvest({
    connection: c, owner: pf.wallet, coin, settings, amountRaw: s.amountRaw, priceUsd: picked.priceUsd, twinPriceUsd: null,
    solUsd: sol, poolReserveUsd: picked.poolReserveUsd!, lossUsd: s.numbers.lossUsd, withApprove: true, memo: "harvo dry run",
  });
  const harvest = { quote: attempt.partial.quote, checks: attempt.partial.checks, sim: attempt.partial.sim, before: attempt.partial.before, after: attempt.partial.after };
  const code = attempt.ok ? "WOULD_HARVEST" : attempt.code;
  return { outcome: { code, sentence: sentenceFor(code, maxCostPct), numbers: s.numbers }, harvest, cost: costView(harvest.quote, s.numbers) };
}

function costView(q: CoinRecord["quote"], n: Numbers): CostView | null {
  if (!q || n.valueUsd === undefined || n.lossUsd === undefined) return null;
  const worstPct = q.worstCostPct ?? q.costPct;
  return { pct: q.costPct, usd: (n.valueUsd * q.costPct) / 100, worstPct, limitPct: limitNeeded(q.costPct, q.gapPct, worstPct), soldUsd: n.valueUsd, lossUsd: n.lossUsd };
}

export interface CoinCheck {
  symbol: string;
  mint: string;
  /** True when the whole harvest passes every check in simulation, at the cost limit below. */
  works: boolean;
  sentence: string;
  cost: CostView | null;
}

/** Can the agent harvest this one coin, and what would it cost? Simulated at the highest limit an owner can approve; nothing is sent. */
export async function checkCoin(c: Connection, cg: CgClient, wallet: string, mint: string, resets?: ResetLookup): Promise<CoinCheck | null> {
  const pf = await portfolio(c, cg, wallet, 8, resets);
  const row = pf.rows.find((r) => r.mint === mint);
  if (!row) return null;
  const about = { symbol: row.symbol, mint };
  if (!row.eligible) return { ...about, works: false, sentence: row.reason ?? "Could not check this coin right now.", cost: null };
  const r = await simulateCoin(c, cg, pf, row, undefined, MAX_COST_PCT);
  return { ...about, works: r.outcome!.code === "WOULD_HARVEST", sentence: r.outcome!.sentence, cost: r.cost ?? null };
}

/**
 * Read any wallet, walk its eligible coins from the biggest loss down and simulate the real transaction
 * for each, stopping at the first that passes every check. Nothing is sent.
 */
export async function dryRun(c: Connection, cg: CgClient, wallet: string, onlyMint?: string, explain?: ReasonOptions, resets?: ResetLookup, onStep: OnStep = () => {}, maxCostPct = STANDARD_COST_PCT): Promise<DryRunResult> {
  const w = await walk(c, cg, wallet, onlyMint, resets, onStep, maxCostPct);
  onStep(w.picked ? `Looking for a similar coin and the recent dip for ${w.picked.symbol}` : "No coin to look at further");
  const steps = await stepsFor(cg, w.picked);
  const r = { ...w, steps, refs: cg.refs };
  onStep("Writing the reason in plain words");
  return { ...r, reason: await reasonFor(r, explain) };
}

/** Similar coin and dip window for the picked coin. A failure is reported in place and never stops the dry run. */
async function stepsFor(cg: CgClient, picked: PortfolioRow | null): Promise<DryRunSteps> {
  if (!picked) return { similar: null, dip: null };
  const [similar, dip] = await Promise.all([
    findSimilar(cg, picked.mint, { max: 3, categories: 2 })
      .then((r) => ({ pick: [...r.twins].sort((a, b) => b.reserveUsd - a.reserveUsd)[0] ?? null, refs: r.refs, categories: r.categories, own: r.own, rejected: [...r.rejected].sort((a, b) => b.reserveUsd - a.reserveUsd).slice(0, 3) }))
      .catch(() => ({ pick: null, refs: [] as CgRef[], error: "CoinGecko did not answer for the similar-coin search." })),
    (async () => {
      const pools = await cg.tokenPools(picked.mint);
      const pool = topPool(pools.json)?.address;
      if (!pool) throw new Error("no pool");
      const candles = await cg.poolHourly(pool);
      return { window: dipWindow(candles.json.data?.attributes?.ohlcv_list ?? []), pool, refs: [pools.ref, candles.ref] };
    })().catch(() => null),
  ]);
  return { similar, dip: dip ?? { window: { hours: 0, drop: null, medianDailyRangePct: null, days: 0 }, pool: "", refs: [], error: "CoinGecko did not return hourly candles for this coin." } };
}

async function reasonFor(r: Omit<DryRunResult, "reason">, explain?: ReasonOptions): Promise<Reason | null> {
  if (!r.picked || !r.outcome) return null;
  const others = r.tried.filter((t) => t.mint !== r.picked!.mint).map((t) => `Another coin, ${t.symbol}, was checked earlier and skipped: ${t.sentence.replace(/this coin/g, t.symbol)}`);
  const d = r.steps.dip?.window;
  const sim = r.steps.similar?.pick;
  const stepFacts = [
    ...(d?.drop ? [`In the last 24 hours the price fell ${pctText(d.drop.pct, 1)} from a high to a later low.`] : []),
    ...(d?.medianDailyRangePct != null ? [`${rangeText(d.medianDailyRangePct, d.days)}.`] : []),
    ...(sim ? [`The deepest similar coin is ${sim.symbol} with a pool of $${sim.reserveUsd.toLocaleString("en-US")}.`] : []),
  ];
  const extra = ["This was a dry run: the whole sale and buy back was simulated on mainnet, and a dry run never sends anything.", ...others, ...stepFacts, r.canHarvest ? "This is the biggest loss whose simulation passes every check." : "None of the coins that were tried can be harvested right now."];
  const numbers = { ...r.outcome.numbers, lossPct: r.picked.lossPct, poolReserveUsd: r.picked.poolReserveUsd ?? undefined };
  return writeReason({ symbol: r.picked.symbol, code: r.outcome.code as never, sentence: r.outcome.sentence, numbers, quote: r.harvest?.quote, checks: r.harvest?.checks }, explain, extra);
}

async function walk(c: Connection, cg: CgClient, wallet: string, onlyMint?: string, resets?: ResetLookup, onStep: OnStep = () => {}, maxCostPct = STANDARD_COST_PCT): Promise<Omit<DryRunResult, "reason" | "steps">> {
  onStep("Reading your coins and what you paid for them from CoinGecko");
  const pf = await portfolio(c, cg, wallet, 8, resets);
  onStep(`Found ${pf.rows.length} ${pf.rows.length === 1 ? "coin" : "coins"} below cost; checking each coin's safety and pool depth`);
  const base = { simulated: true as const, wallet: pf.wallet, portfolio: pf, at: new Date().toISOString() };
  const queue = pf.rows.filter((r) => r.eligible && (!onlyMint || r.mint === onlyMint)).slice(0, MAX_DRY_RUN_COINS);
  const tried: DryRunTry[] = [];
  let first: { row: PortfolioRow; res: CoinResult } | null = null;
  for (const row of queue) {
    let res: CoinResult;
    try {
      res = await simulateCoin(c, cg, pf, row, onStep, maxCostPct);
    } catch {
      res = { outcome: { code: "FAILED_RPC", sentence: sentenceFor("FAILED_RPC"), numbers: {} }, harvest: null };
    }
    tried.push({ symbol: row.symbol, mint: row.mint, code: res.outcome!.code, sentence: res.outcome!.sentence });
    onStep(res.outcome!.code === "WOULD_HARVEST" ? `${row.symbol}: every check passed` : `${row.symbol}: did not pass (${res.outcome!.code})`);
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
