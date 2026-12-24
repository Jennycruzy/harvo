import { PublicKey, type Connection } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { ata, buildHarvest, buildRebuy, minimumReturn, tokenProgramFor, type HarvestBuild, type RebuyBuild } from "./build.js";
import { allPass, firstFailure, runChecks, type CheckResult } from "./checks.js";
import { AGENT_ADDRESS, WSOL_MINT } from "./constants.js";
import { judgeQuote, slippageBps } from "./decide.js";
import { costLimitFor, limitsFor, worstCostPct } from "./limits.js";
import { readMintExtensions } from "./onchain.js";
import { simulate, type SimOutcome } from "./sim.js";
import type { CoinRecord } from "./record.js";
import type { CoinSetting, OutcomeCode, Settings } from "./types.js";

export interface HarvestRequest {
  connection: Connection;
  owner: string;
  coin: CoinSetting;
  settings: Settings;
  amountRaw: bigint;
  priceUsd: number;
  twinPriceUsd: number | null;
  solUsd: number;
  poolReserveUsd: number;
  /** Loss this harvest would book, USD. Compared with the cost when the owner approved a higher limit. */
  lossUsd?: number;
  /** Put the owner permission inside the transaction (dry runs only). */
  withApprove: boolean;
  memo: string;
  priorityMicroLamports?: number;
  /** Pool price from CoinGecko's WebSocket. Missing or null means REST only, which is recorded. */
  streamPrice?: (mint: string) => Promise<{ priceUsd: number } | null>;
}

export type HarvestAttempt =
  | { ok: false; code: OutcomeCode; partial: Partial<CoinRecord> }
  | { ok: true; build: HarvestBuild; sim: SimOutcome; checks: CheckResult[]; partial: Partial<CoinRecord> };

const logsTail = (s: SimOutcome) => s.logs.slice(-6);

/**
 * Quote, build, compare with CoinGecko, simulate and check one harvest.
 * Returns a transaction only when every step passed; it never sends anything.
 */
export async function prepareHarvest(r: HarvestRequest): Promise<HarvestAttempt> {
  const { connection: c, coin } = r;
  const settings = { ...r.settings, maxCostPct: costLimitFor(r.settings.maxCostPct, coin.pack) };
  const mint = new PublicKey(coin.mint);

  const ext = await readMintExtensions(c, coin.mint);
  if (ext.unsupported.length) return { ok: false, code: "TOKEN2022_UNSUPPORTED", partial: { numbers: { extensions: ext.unsupported } } };
  const tokenProgram = await tokenProgramFor(c, mint);

  const units = Number(r.amountRaw) / 10 ** coin.decimals;
  const soldValueUsd = units * r.priceUsd;
  const impactPct = (soldValueUsd / r.poolReserveUsd) * 100;

  let build: Awaited<ReturnType<typeof buildHarvest>>;
  try {
    build = await buildHarvest({
      connection: c,
      agent: new PublicKey(AGENT_ADDRESS),
      owner: new PublicKey(r.owner),
      mint,
      decimals: coin.decimals,
      tokenProgram,
      amountRaw: r.amountRaw,
      pack: coin.pack,
      twinMint: coin.twinMint ? new PublicKey(coin.twinMint) : undefined,
      slippageBps: slippageBps(impactPct),
      withApprove: r.withApprove,
      memo: r.memo,
      priorityMicroLamports: r.priorityMicroLamports,
    });
  } catch (e) {
    // The swap service cannot route this coin (for example a pool it does not index). That is a skip, not a crash.
    if (/TOKEN_NOT_TRADABLE/.test(String(e))) return { ok: false, code: "NOT_TRADABLE", partial: {} };
    if (/MARKET_NOT_FOUND|COULD_NOT_FIND_ANY_ROUTE|NO_ROUTES_FOUND|^Error: transaction is \d+ bytes, over/.test(String(e))) return { ok: false, code: "NO_ROUTE", partial: {} };
    throw e;
  }

  // Price the quote the way CoinGecko prices things.
  const out1 = Number(build.quote1.outAmount);
  const leg1UsdOut = coin.pack === "wait31" ? out1 / 1e6 : (out1 / 1e9) * r.solUsd;
  const impliedPriceUsd = leg1UsdOut / units;
  let returnedValueUsd: number;
  if (coin.pack === "wait31") returnedValueUsd = out1 / 1e6;
  else if (coin.pack === "twin") {
    if (r.twinPriceUsd === null || coin.twinDecimals === undefined || !build.quote2) {
      return { ok: false, code: "COST_UNKNOWN", partial: {} };
    }
    returnedValueUsd = (Number(build.quote2.outAmount) / 10 ** coin.twinDecimals) * r.twinPriceUsd;
  } else {
    returnedValueUsd = (Number(build.quote2!.outAmount) / 10 ** coin.decimals) * r.priceUsd;
  }

  const assured = minimumReturn(build.quote1, build.quote2);
  const stream = r.streamPrice ? await r.streamPrice(coin.mint).catch(() => null) : null;
  const verdict = judgeQuote({ soldValueUsd, returnedValueUsd, impliedPriceUsd, cgPriceUsd: r.priceUsd, streamPriceUsd: stream?.priceUsd ?? null, assured, lossUsd: r.lossUsd }, settings);
  const quote: CoinRecord["quote"] = {
    leg1: { in: build.quote1.inAmount, out: build.quote1.outAmount, venues: build.quote1.routePlan.map((x) => x.swapInfo.label) },
    leg2: build.quote2 ? { in: build.quote2.inAmount, out: build.quote2.outAmount, venues: build.quote2.routePlan.map((x) => x.swapInfo.label) } : undefined,
    impliedPriceUsd: round(impliedPriceUsd),
    cgPriceUsd: r.priceUsd,
    gapPct: round(verdict.gapPct),
    costPct: round(verdict.costPct),
    costUsd: round((soldValueUsd * verdict.costPct) / 100),
    worstCostPct: round(worstCostPct(verdict.costPct, assured)),
    sameVenue: build.sameVenue,
    streamPriceUsd: stream?.priceUsd ?? null,
  };
  if (!verdict.ok) return { ok: false, code: verdict.code, partial: { quote } };

  const a = build.accounts;
  const sim = await simulate(c, build, [r.owner, AGENT_ADDRESS, a.ownerCoinAta, a.ownerDestAta, a.agentCoinAta, a.agentWsolAta].map((k) => k.toString()));
  const destKey = a.ownerDestAta.toBase58();
  const destDelta = (sim.post.get(destKey)?.token?.amount ?? 0n) - (sim.pre.get(destKey)?.token?.amount ?? 0n);
  let receivedValueUsd: number | null = null;
  if (coin.pack === "wait31") receivedValueUsd = Number(destDelta) / 1e6;
  else if (coin.pack === "twin" && r.twinPriceUsd !== null && coin.twinDecimals !== undefined) receivedValueUsd = (Number(destDelta) / 10 ** coin.twinDecimals) * r.twinPriceUsd;

  const checks = runChecks({
    simErr: sim.err,
    pre: sim.pre,
    post: sim.post,
    ixs: sim.ixs,
    signers: sim.signers,
    owner: r.owner,
    agent: AGENT_ADDRESS,
    ownerSrcAta: a.ownerCoinAta.toBase58(),
    ownerDestAta: destKey,
    agentCoinAta: a.agentCoinAta.toBase58(),
    agentWsolAta: a.agentWsolAta.toBase58(),
    amountRaw: r.amountRaw,
    pack: coin.pack,
    soldValueUsd,
    receivedValueUsd,
    minReturnPct: limitsFor(settings.maxCostPct).minReturnPct,
    withApprove: r.withApprove,
    destAtaCreated: coin.pack !== "same" && !sim.pre.get(destKey),
  });
  const partial: Partial<CoinRecord> = {
    quote,
    checks,
    sim: { err: sim.err, unitsConsumed: sim.unitsConsumed, bytes: build.bytes, logsTail: logsTail(sim) },
    before: { ownerUnits: String(sim.pre.get(a.ownerCoinAta.toBase58())?.token?.amount ?? 0n), ownerDestUnits: String(sim.pre.get(destKey)?.token?.amount ?? 0n) },
    after: { ownerUnits: String(sim.post.get(a.ownerCoinAta.toBase58())?.token?.amount ?? 0n), ownerDestUnits: String(sim.post.get(destKey)?.token?.amount ?? 0n) },
  };
  if (!allPass(checks)) return { ok: false, code: `SIM_FAILED:${firstFailure(checks)}`, partial };
  return { ok: true, build, sim, checks, partial };
}
const round = (n: number) => Number(n.toFixed(6));

export interface RebuyRequest {
  connection: Connection;
  owner: string;
  coin: CoinSetting;
  settings: Settings;
  usdcRaw: bigint;
  priceUsd: number;
  poolReserveUsd: number;
  withApprove: boolean;
  memo: string;
}

export type RebuyAttempt =
  | { ok: false; code: OutcomeCode; partial: Partial<CoinRecord> }
  | { ok: true; build: RebuyBuild; sim: SimOutcome; checks: CheckResult[]; partial: Partial<CoinRecord> };

/** Buy the coin back after the waiting period. Same rules as a harvest: quote, compare with CoinGecko, simulate, check. */
export async function prepareRebuy(r: RebuyRequest): Promise<RebuyAttempt> {
  const { connection: c, coin } = r;
  const settings = { ...r.settings, maxCostPct: costLimitFor(r.settings.maxCostPct, coin.pack) };
  const mint = new PublicKey(coin.mint);
  const ext = await readMintExtensions(c, coin.mint);
  if (ext.unsupported.length) return { ok: false, code: "TOKEN2022_UNSUPPORTED", partial: {} };
  const tokenProgram = await tokenProgramFor(c, mint);
  const spendUsd = Number(r.usdcRaw) / 1e6;
  const build = await buildRebuy({
    connection: c, agent: new PublicKey(AGENT_ADDRESS), owner: new PublicKey(r.owner), mint, tokenProgram,
    usdcRaw: r.usdcRaw, slippageBps: slippageBps((spendUsd / r.poolReserveUsd) * 100), withApprove: r.withApprove, memo: r.memo,
  });
  const outUnits = Number(build.quote.outAmount) / 10 ** coin.decimals;
  const impliedPriceUsd = spendUsd / outUnits;
  const verdict = judgeQuote({ soldValueUsd: spendUsd, returnedValueUsd: outUnits * r.priceUsd, impliedPriceUsd, cgPriceUsd: r.priceUsd, assured: minimumReturn(build.quote, null) }, settings);
  const quote: CoinRecord["quote"] = {
    leg1: { in: build.quote.inAmount, out: build.quote.outAmount, venues: build.quote.routePlan.map((x) => x.swapInfo.label) },
    impliedPriceUsd: round(impliedPriceUsd), cgPriceUsd: r.priceUsd, gapPct: round(verdict.gapPct), costPct: round(verdict.costPct), sameVenue: false, streamPriceUsd: null,
  };
  if (!verdict.ok) return { ok: false, code: verdict.code, partial: { quote } };

  const a = build.accounts;
  const wsolAta = ata(new PublicKey(WSOL_MINT), new PublicKey(AGENT_ADDRESS), TOKEN_PROGRAM_ID).toBase58();
  const sim = await simulate(c, { tx: build.tx, tables: build.tables } as never, [r.owner, AGENT_ADDRESS, a.ownerUsdcAta.toBase58(), a.ownerCoinAta.toBase58(), a.agentUsdcAta.toBase58(), wsolAta]);
  const coinKey = a.ownerCoinAta.toBase58();
  const delta = (sim.post.get(coinKey)?.token?.amount ?? 0n) - (sim.pre.get(coinKey)?.token?.amount ?? 0n);
  const checks = runChecks({
    simErr: sim.err, pre: sim.pre, post: sim.post, ixs: sim.ixs, signers: sim.signers, owner: r.owner, agent: AGENT_ADDRESS,
    ownerSrcAta: a.ownerUsdcAta.toBase58(), ownerDestAta: coinKey, agentCoinAta: a.agentUsdcAta.toBase58(), agentWsolAta: wsolAta,
    amountRaw: r.usdcRaw, pack: "twin", soldValueUsd: spendUsd, receivedValueUsd: (Number(delta) / 10 ** coin.decimals) * r.priceUsd,
    minReturnPct: limitsFor(settings.maxCostPct).minReturnPct, withApprove: r.withApprove, destAtaCreated: !sim.pre.get(coinKey),
  });
  const partial: Partial<CoinRecord> = {
    quote, checks,
    sim: { err: sim.err, unitsConsumed: sim.unitsConsumed, bytes: build.bytes, logsTail: logsTail(sim) },
    before: { ownerUnits: String(sim.pre.get(coinKey)?.token?.amount ?? 0n) },
    after: { ownerUnits: String(sim.post.get(coinKey)?.token?.amount ?? 0n) },
  };
  if (!allPass(checks)) return { ok: false, code: `SIM_FAILED:${firstFailure(checks)}`, partial };
  return { ok: true, build, sim, checks, partial };
}
