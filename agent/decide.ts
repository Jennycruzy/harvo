import { BUDGET_WHY, TOPUP_LINE } from "./topup.js";
import { LIMITS } from "./constants.js";
import { limitsFor, MAX_COST_PCT, MIN_LOSS_TO_COST, STANDARD_COST_PCT, worstCostPct } from "./limits.js";
import type { CoinSetting, OutcomeCode, Settings, TokenInfo } from "./types.js";

/** Plain-words sentence for every outcome code, shown on the runs page. */
export const SENTENCES: Record<string, string> = {
  HARVESTED: "Sold the coin at a loss and bought it back in one transaction.",
  NOTHING_TO_DO: "The coin is not down enough against your cost, so nothing was done.",
  BELOW_MIN_LOSS: "The loss is smaller than the minimum you set, so nothing was done.",
  COST_ABOVE_LIMIT: "The round trip would cost more than the limit you set, so nothing was sent.",
  COST_VS_LOSS: `The loss is less than ${MIN_LOSS_TO_COST} times what the round trip could cost, so it is not worth it and nothing was sent.`,
  PRICE_GAP: "The swap price and the CoinGecko price differ by more than 1%, so nothing was sent.",
  SIZE_CAP: "The trade would be too large for the pool, so nothing was sent.",
  SAFETY_CHECK: "CoinGecko's token check did not pass, so the agent left the coin alone.",
  COST_UNKNOWN: "CoinGecko has no average cost for this coin in this wallet, so nothing was done.",
  BUDGET_SPENT: `${TOPUP_LINE} ${BUDGET_WHY}`,
  DELEGATE_REPLACED: "Another app took over the permission on this coin, so the agent stopped for it.",
  REVOKED: "The permission was revoked, so the agent stopped for this coin.",
  ALREADY_TODAY: "This coin was already harvested today (UTC). One harvest per coin per day.",
  TOKEN2022_UNSUPPORTED: "This coin uses a token type the agent does not handle.",
  FAILED_RPC: "The Solana network did not answer in time. Nothing was sent.",
  NO_ROUTE: "The swap service has no route for this coin that fits in one transaction right now, so nothing was sent.",
  NOT_TRADABLE: "Jupiter, the swap service the agent uses, does not trade this coin, so it cannot be sold and bought back.",
  DROPPED: "The transaction was sent but did not land.",
  MISSED: "The runner did not check in at this time.",
  PENDING: "The transaction was sent and is waiting to be confirmed.",
  REBUY_SCHEDULED: "Sold earlier at a loss. The agent buys this coin back once 31 days have passed.",
  REBOUGHT: "The 31 days have passed and the agent bought the coin back into your wallet.",
  REBUY_BLOCKED: "The buy back is due but could not be done, so nothing was sent.",
  WOULD_HARVEST: "SIMULATED, NOTHING SENT. The agent would have sold and bought back this coin.",
};

export const TEST_HARVEST_NOTE = "test harvest, no loss booked";
export const TEST_HARVEST_SENTENCE = "Test harvest: sold and bought back in one transaction to prove the flow; no loss booked.";

/** True for a harvest that was run by hand to prove the flow and booked no loss. */
export const isTestHarvest = (c: { code: string; numbers: Record<string, unknown> }): boolean =>
  (c.code === "HARVESTED" || c.code === "PENDING") && c.numbers.note === TEST_HARVEST_NOTE;

/** The sentence to show for a coin record. Old test-harvest files carry a contradictory sentence, so they are corrected here, never in the file. */
export const displaySentence = (c: { code: string; sentence: string; numbers: Record<string, unknown> }): string =>
  isTestHarvest(c) ? TEST_HARVEST_SENTENCE : c.code === "BUDGET_SPENT" ? SENTENCES.BUDGET_SPENT! : c.sentence;

/** The sentence for a code. With the owner's cost limit, the sentence names the limit that applied. */
export const sentenceFor = (code: OutcomeCode, maxCostPct: number = STANDARD_COST_PCT): string => {
  const limits = limitsFor(maxCostPct);
  if (code === "PRICE_GAP" && limits.raised) return `The swap price and the CoinGecko price differ by more than ${limits.priceGapPct}%, so nothing was sent.`;
  if (code === "COST_ABOVE_LIMIT" && limits.costPct === MAX_COST_PCT) return `The round trip could cost more than ${MAX_COST_PCT}%, the highest limit Harvo allows, so nothing was sent.`;
  if (code.startsWith("SIM_FAILED:")) {
    return `The simulation failed the "${code.slice("SIM_FAILED:".length)}" check, so nothing was sent.`;
  }
  return SENTENCES[code] ?? code;
};

export interface OnChainState {
  /** Delegate on the owner's token account, or null when none. */
  delegate: string | null;
  delegatedAmount: bigint;
  balance: bigint;
}

export interface CgInputs {
  /** Average buy price in USD from wallet PnL; null when CoinGecko has none. */
  avgCostUsd: number | null;
  priceUsd: number | null;
  info: TokenInfo | null;
  poolReserveUsd: number | null;
}

export interface ScreenInput {
  settings: Settings;
  coin: CoinSetting;
  agent: string;
  onchain: OnChainState;
  cg: CgInputs;
  harvestedToday: boolean;
  /** Raw units this agent has already sold for this coin under the current grant. */
  spentRaw: bigint;
}

export interface Numbers {
  units?: number;
  priceUsd?: number;
  avgCostUsd?: number;
  lossUsd?: number;
  lossPct?: number;
  valueUsd?: number;
  poolReserveUsd?: number;
  amountRaw?: string;
  [extra: string]: unknown;
}

export type Screen =
  | { proceed: false; code: OutcomeCode; sentence: string; numbers: Numbers }
  | { proceed: true; amountRaw: bigint; numbers: Numbers };

const skip = (code: OutcomeCode, numbers: Numbers = {}): Screen => ({
  proceed: false,
  code,
  sentence: sentenceFor(code),
  numbers,
});

/** Fills in what CoinGecko does not know about the mint and freeze authority with what the mint itself says on chain. */
export function fillAuthorities(info: TokenInfo, chain: Pick<TokenInfo, "mintAuthority" | "freezeAuthority">): TokenInfo {
  return {
    ...info,
    mintAuthority: info.mintAuthority === "unknown" ? chain.mintAuthority : info.mintAuthority,
    freezeAuthority: info.freezeAuthority === "unknown" ? chain.freezeAuthority : info.freezeAuthority,
  };
}

/** Which of the three parts of the mint authority rule a token misses, in plain words. Empty when it meets all three. */
export function mintAuthorityGaps(info: TokenInfo, reserveUsd: number | null): string[] {
  const gaps: string[] = [];
  if (info.coingeckoCoinId === null) gaps.push("CoinGecko does not list it as a coin");
  if ((info.gtScore ?? 0) < 70) gaps.push(`its CoinGecko trust score is ${info.gtScore === null ? "unknown" : Math.round(info.gtScore)}, below 70`);
  if ((reserveUsd ?? 0) < 1_000_000) gaps.push(`its pool holds ${reserveUsd === null ? "an unknown amount" : usd(reserveUsd)}, below $1M`);
  return gaps;
}

/** A live mint authority is normal for bridged and staked tokens when CoinGecko lists the coin, trusts it and the pool is deep. */
export function mintAuthorityAccepted(info: TokenInfo, reserveUsd: number | null): boolean {
  return info.mintAuthority === "yes" && info.coingeckoCoinId !== null && (info.gtScore ?? 0) >= 70 && (reserveUsd ?? 0) >= 1_000_000;
}

const usd = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 2 : 0 })}`;

/** What the agent would sell of a holding worth valueUsd: never more than its share cap of the pool. */
export const sellableValueUsd = (valueUsd: number, reserveUsd: number | null): number =>
  Math.min(valueUsd, ((reserveUsd ?? 0) * LIMITS.maxPoolSharePct) / 100);

/** Why the token check fails, in plain words, or null when it passes. */
export function safetyFailure(info: TokenInfo | null, reserveUsd: number | null, soldValueUsd: number | null = null): string | null {
  if (!info) return "no token info";
  if (info.mintAuthority === "unknown") return "mint authority could not be read";
  if (info.mintAuthority === "yes" && !mintAuthorityAccepted(info, reserveUsd)) {
    return `the issuer can still create more of this token. That is accepted only for a CoinGecko-listed coin with a trust score of 70 or more and a pool of $1M or more, and here ${mintAuthorityGaps(info, reserveUsd).join(" and ")}`;
  }
  if (info.freezeAuthority !== "no") return info.freezeAuthority === "yes" ? "the issuer can freeze accounts (freeze authority is live)" : "freeze authority could not be read";
  if (info.isHoneypot === "yes") return "flagged as honeypot";
  if (info.gtScore === null || info.gtScore < LIMITS.minGtScore) return "CoinGecko trust score is below the floor";
  if (reserveUsd === null || reserveUsd < LIMITS.minPoolReserveUsd) {
    return `the pool holds ${reserveUsd === null ? "an unknown amount" : usd(reserveUsd)}, below the $${LIMITS.minPoolReserveUsd.toLocaleString("en-US")} minimum`;
  }
  if (soldValueUsd !== null && soldValueUsd > (reserveUsd * LIMITS.maxSoldPoolSharePct) / 100) {
    return `the sale of ${usd(soldValueUsd)} would be more than ${LIMITS.maxSoldPoolSharePct}% of the ${usd(reserveUsd)} pool`;
  }
  return null;
}

/** A sentence to show when the check passes only because the mint authority rule applied. */
export function safetyNote(info: TokenInfo | null, reserveUsd: number | null): string | null {
  return info && mintAuthorityAccepted(info, reserveUsd) && safetyFailure(info, reserveUsd) === null
    ? `The issuer holds the mint authority. That is accepted here because CoinGecko lists it as a coin (${info.coingeckoCoinId}), its trust score is ${Math.round(info.gtScore ?? 0)} (70 or more) and its pool holds ${usd(reserveUsd ?? 0)} ($1M or more).`
    : null;
}

/**
 * First half of the decision: everything that can be settled before asking for a quote.
 * Pure: the same inputs always give the same answer.
 */
export function screen(input: ScreenInput): Screen {
  const { settings, coin, agent, onchain, cg } = input;

  if (onchain.delegate === null) {
    // The token program clears the delegate when the allowance reaches zero, so an empty
    // delegate after the whole budget was sold is a spent budget, not a revoke.
    return skip(input.spentRaw >= BigInt(coin.budget) ? "BUDGET_SPENT" : "REVOKED");
  }
  if (onchain.delegate !== agent) return skip("DELEGATE_REPLACED");

  if (input.harvestedToday) return skip("ALREADY_TODAY");

  if (safetyFailure(cg.info, cg.poolReserveUsd) !== null) return skip("SAFETY_CHECK");

  if (cg.avgCostUsd === null || !(cg.avgCostUsd > 0)) return skip("COST_UNKNOWN");
  if (cg.priceUsd === null || !(cg.priceUsd > 0)) return skip("FAILED_RPC");

  const scale = 10 ** coin.decimals;
  const lossPctFull = ((cg.avgCostUsd - cg.priceUsd) / cg.avgCostUsd) * 100;
  const base: Numbers = {
    priceUsd: cg.priceUsd,
    avgCostUsd: cg.avgCostUsd,
    lossPct: round(lossPctFull, 4),
    poolReserveUsd: cg.poolReserveUsd ?? undefined,
  };
  if (!(lossPctFull >= settings.thresholdPct)) return skip("NOTHING_TO_DO", base);

  // Size: what the owner holds, what the permission covers, what the pool can take.
  const covered = minBig(onchain.balance, onchain.delegatedAmount);
  if (covered <= 0n) return skip("BUDGET_SPENT", base);
  const grantCap = BigInt(coin.budget);
  let amount = minBig(covered, grantCap);
  const poolCapUnits = ((cg.poolReserveUsd ?? 0) * (LIMITS.maxPoolSharePct / 100)) / cg.priceUsd;
  const poolCapRaw = BigInt(Math.floor(poolCapUnits * scale));
  if (poolCapRaw <= 0n) return skip("SIZE_CAP", base);
  amount = minBig(amount, poolCapRaw);

  const units = Number(amount) / scale;
  if (safetyFailure(cg.info, cg.poolReserveUsd, units * cg.priceUsd) !== null) return skip("SAFETY_CHECK", base);
  const lossUsd = units * (cg.avgCostUsd - cg.priceUsd);
  const numbers: Numbers = {
    ...base,
    units,
    lossUsd: round(lossUsd, 6),
    valueUsd: round(units * cg.priceUsd, 6),
    amountRaw: amount.toString(),
  };
  if (!(lossUsd >= settings.minLossUsd)) {
    // If the pool cap made the trade too small to matter, say so; otherwise the loss is just small.
    return skip(amount < covered && amount === poolCapRaw ? "SIZE_CAP" : "BELOW_MIN_LOSS", numbers);
  }
  return { proceed: true, amountRaw: amount, numbers };
}

export interface QuoteView {
  /** Value sold, from the Jupiter quote, in USD (inAmount at CoinGecko price). */
  soldValueUsd: number;
  /** What the round trip returns, in USD at CoinGecko prices. */
  returnedValueUsd: number;
  /** Price implied by the first Jupiter leg, USD per unit. */
  impliedPriceUsd: number;
  cgPriceUsd: number;
  /** Optional second price source (pool price over WebSocket), USD per unit. */
  streamPriceUsd?: number | null;
  /** Share of the quote the swaps guarantee after slippage, 0 to 1. */
  assured?: number;
  /** Loss this harvest would book, USD. */
  lossUsd?: number;
}

export type QuoteJudgement = { ok: true; costPct: number; gapPct: number } | { ok: false; code: OutcomeCode; costPct: number; gapPct: number };

/** Second half: compare the quote with CoinGecko and with the cost limit. */
export function judgeQuote(view: QuoteView, settings: Settings): QuoteJudgement {
  const gapPct = (Math.abs(view.impliedPriceUsd - view.cgPriceUsd) / view.cgPriceUsd) * 100;
  const costPct = ((view.soldValueUsd - view.returnedValueUsd) / view.soldValueUsd) * 100;
  const limits = limitsFor(settings.maxCostPct);
  if (gapPct > limits.priceGapPct) return { ok: false, code: "PRICE_GAP", costPct, gapPct };
  if (view.streamPriceUsd != null) {
    const streamGap = (Math.abs(view.streamPriceUsd - view.cgPriceUsd) / view.cgPriceUsd) * 100;
    if (streamGap > limits.priceGapPct) return { ok: false, code: "PRICE_GAP", costPct, gapPct: streamGap };
  }
  if (costPct > limits.costPct) return { ok: false, code: "COST_ABOVE_LIMIT", costPct, gapPct };
  if (limits.raised) {
    const worst = worstCostPct(costPct, view.assured ?? 1);
    if (worst > limits.costPct) return { ok: false, code: "COST_ABOVE_LIMIT", costPct, gapPct };
    if (costPct > STANDARD_COST_PCT && view.lossUsd !== undefined && ((view.soldValueUsd * worst) / 100) * MIN_LOSS_TO_COST > view.lossUsd) return { ok: false, code: "COST_VS_LOSS", costPct, gapPct };
  }
  return { ok: true, costPct, gapPct };
}

/** Slippage per leg: the smaller of 0.5% and three times the expected impact, never below 0.1%. */
export function slippageBps(expectedImpactPct: number): number {
  const bps = Math.ceil(expectedImpactPct * 100 * 3);
  return Math.max(10, Math.min(LIMITS.maxSlippageBps, bps));
}

export const utcDate = (d: Date): string => d.toISOString().slice(0, 10);

const minBig = (a: bigint, b: bigint): bigint => (a < b ? a : b);
const round = (n: number, dp: number): number => Number(n.toFixed(dp));
