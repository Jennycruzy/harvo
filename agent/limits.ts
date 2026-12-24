import { LIMITS } from "./constants.js";
import type { Pack } from "./types.js";

/** The cost limit every permission starts with, percent of the value sold. */
export const STANDARD_COST_PCT = 1;
/** The highest cost limit an owner can approve. A higher number in a permission is treated as this one. */
export const MAX_COST_PCT = 6;
/** Above the standard limit, the loss booked must be at least this many times the cost. */
export const MIN_LOSS_TO_COST = 10;

export interface TradeLimits {
  /** Highest round trip cost, percent of the value sold. */
  costPct: number;
  /** Largest gap between the swap price and the CoinGecko price, percent. */
  priceGapPct: number;
  /** Share of the sold value that must come back, percent. */
  minReturnPct: number;
  /** True when the owner approved more than the standard limit. */
  raised: boolean;
}

/**
 * Every price limit follows from the one number the owner signed. At 1% or less they are the standard limits.
 * Above it, the least that must come back is exactly what the owner approved, fees and slippage included.
 */
export function limitsFor(maxCostPct: number): TradeLimits {
  const costPct = Math.min(Number.isFinite(maxCostPct) ? maxCostPct : 0, MAX_COST_PCT);
  if (costPct <= STANDARD_COST_PCT) return { costPct, priceGapPct: LIMITS.maxPriceGapPct, minReturnPct: LIMITS.minReturnPct, raised: false };
  return { costPct, priceGapPct: costPct, minReturnPct: 100 - costPct, raised: true };
}

/** The most the round trip can cost once slippage is counted. `assured` is the share of the quote the swaps guarantee. */
export const worstCostPct = (costPct: number, assured: number): number => 100 - (100 - costPct) * assured;

/** The smallest limit, in half percents, that lets this quote through with a little room, or null when none does. */
export function limitNeeded(costPct: number, gapPct: number, worstPct: number): number | null {
  if (costPct <= STANDARD_COST_PCT && gapPct <= STANDARD_COST_PCT) return STANDARD_COST_PCT;
  const need = Math.max(worstPct, gapPct);
  if (need > MAX_COST_PCT) return null;
  return Math.min(MAX_COST_PCT, Math.ceil((need + 0.25) * 2) / 2);
}

/**
 * The cost limit for a coin in this pack. The 31-day pack sells now and buys back later, each judged on its own, so a
 * raised limit could be paid twice; it stays at the standard one whatever the permission says.
 */
export const costLimitFor = (maxCostPct: number, pack: Pack): number => (pack === "wait31" ? Math.min(maxCostPct, STANDARD_COST_PCT) : maxCostPct);
