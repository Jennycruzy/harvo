import { LIMITS } from "./constants.js";

/** The line above the coin list. A coin that is below cost by less than the minimum listed loss is not "not below cost". */
export function belowCostSentence(pf: { belowCostCount: number; belowCostAll: number; totalLossUsd: number }, money: (n: number) => string): string {
  if (pf.belowCostCount > 0) return `${pf.belowCostCount} coin${pf.belowCostCount === 1 ? "" : "s"} below cost, ${money(pf.totalLossUsd)} down in total.`;
  if (pf.belowCostAll > 0) {
    const n = pf.belowCostAll;
    return `${n} coin${n === 1 ? " is" : "s are"} below your average cost, but ${n === 1 ? "it is not" : "none is"} down by ${money(LIMITS.minListedLossUsd)} or more, so ${n === 1 ? "it is" : "they are"} not listed.`;
  }
  return "None of the coins in this wallet are below your average cost.";
}
