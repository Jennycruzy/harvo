import type { CoinRecord } from "./record.js";

type Quote = NonNullable<CoinRecord["quote"]>;

/** "Sold on Raydium, bought back on Raydium (the same venue: no other route was found)". The venues are the exchanges Jupiter routed each leg through. */
export function venueLine(q: Pick<Quote, "leg1" | "leg2" | "sameVenue">): string {
  const sell = q.leg1.venues.length ? q.leg1.venues.join(" + ") : "an unnamed venue";
  if (!q.leg2) return `Sold on ${sell}.`;
  const buy = q.leg2.venues.length ? q.leg2.venues.join(" + ") : "an unnamed venue";
  const same = q.sameVenue || sell === buy;
  return `Sold on ${sell}, bought back on ${buy}${same ? " (the same venue: Jupiter found no other route for the buy back)" : " (a different venue)"}.`;
}
