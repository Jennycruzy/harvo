import type { Connection } from "@solana/web3.js";
import type { CgClient } from "./cg.js";
import { AGENT_ADDRESS } from "./constants.js";
import { screen, sentenceFor, type Numbers } from "./decide.js";
import { prepareHarvest } from "./harvest.js";
import { readTokenAccount } from "./onchain.js";
import type { CoinRecord } from "./record.js";
import type { CgRef, Settings } from "./types.js";
import { portfolio, type Portfolio, type PortfolioRow } from "./portfolio.js";

export interface DryRunResult {
  simulated: true;
  wallet: string;
  portfolio: Portfolio;
  picked: PortfolioRow | null;
  outcome: { code: string; sentence: string; numbers: Numbers } | null;
  harvest: Pick<CoinRecord, "quote" | "checks" | "sim" | "before" | "after"> | null;
  refs: CgRef[];
  at: string;
}

/** Read any wallet, pick its biggest harvestable loss and simulate the real transaction. Nothing is sent. */
export async function dryRun(c: Connection, cg: CgClient, wallet: string, onlyMint?: string): Promise<DryRunResult> {
  const pf = await portfolio(c, cg, wallet);
  const base = { simulated: true as const, wallet: pf.wallet, portfolio: pf, at: new Date().toISOString() };
  const picked = pf.rows.find((r) => r.eligible && (!onlyMint || r.mint === onlyMint)) ?? null;
  if (!picked) return { ...base, picked: null, outcome: null, harvest: null, refs: cg.refs };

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
  if (!s.proceed) return { ...base, picked, outcome: { code: s.code, sentence: s.sentence, numbers: s.numbers }, harvest: null, refs: cg.refs };

  const attempt = await prepareHarvest({
    connection: c, owner: pf.wallet, coin, settings, amountRaw: s.amountRaw, priceUsd: picked.priceUsd, twinPriceUsd: null,
    solUsd: sol, poolReserveUsd: picked.poolReserveUsd!, withApprove: true, memo: "harvo dry run",
  });
  const harvest = { quote: attempt.partial.quote, checks: attempt.partial.checks, sim: attempt.partial.sim, before: attempt.partial.before, after: attempt.partial.after };
  const code = attempt.ok ? "WOULD_HARVEST" : attempt.code;
  return { ...base, picked, outcome: { code, sentence: sentenceFor(code), numbers: s.numbers }, harvest, refs: cg.refs };
}

import { parseTokenInfo } from "./cg.js";
function parseInfo(r: Awaited<ReturnType<CgClient["tokenInfo"]>>) {
  return parseTokenInfo(r.json);
}
