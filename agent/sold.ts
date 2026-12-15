import { isTestHarvest } from "./decide.js";
import type { CoinRecord } from "./record.js";

/** Dollars for the sold line: two places, four for amounts under a cent so a tiny sale does not read $0.00. */
export const soldMoney = (n: number): string => {
  const d = n > 0 && n < 0.01 ? 4 : 2;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
};

const unitsText = (n: number): string => n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 6 });

/** What the coins sold were worth when sold, from the run's own number. Null when the run does not carry it. */
export const valueSold = (c: Pick<CoinRecord, "numbers">): number | null => (c.numbers.valueUsd != null && Number.isFinite(Number(c.numbers.valueUsd)) ? Number(c.numbers.valueUsd) : null);

/** "Sold 3,860 real worth $0.07, loss booked $5.53 against cost, and bought it back in the same transaction". Both figures are shown: the sale can be small while the loss against cost is bigger. */
export function soldSentence(c: Pick<CoinRecord, "symbol" | "code" | "numbers">): string {
  if (isTestHarvest(c) || c.numbers.units == null) return `Test harvest: sold ${c.symbol} and bought it back in one transaction to prove the flow; no loss booked.`;
  const v = valueSold(c);
  const worth = v !== null ? ` worth ${soldMoney(v)}` : "";
  return `Sold ${unitsText(Number(c.numbers.units))} ${c.symbol}${worth}, loss booked ${soldMoney(Number(c.numbers.lossUsd ?? 0))} against cost, and bought it back in the same transaction`;
}
