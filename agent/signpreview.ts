import { unitsShort } from "./units.js";
export interface PreviewCoin {
  symbol: string;
  mint: string;
  /** Units held now. */
  units: number;
  priceUsd: number;
}

export interface PreviewRow {
  symbol: string;
  mint: string;
  capUnits: number;
  /** What the capped amount is worth at today's CoinGecko price. */
  capUsd: number;
}

/** What the owner signs for each chosen coin: the cap is the budget times the position, never more. */
export function signPreview(coins: PreviewCoin[], multiple: number): PreviewRow[] {
  return coins.map((c) => ({ symbol: c.symbol, mint: c.mint, capUnits: c.units * multiple, capUsd: c.units * multiple * c.priceUsd }));
}

const unitsText = unitsShort;
const usdText = (n: number): string => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "1,000 WIF (about $1,234.56)" */
export const capText = (r: PreviewRow): string => `${unitsText(r.capUnits)} ${r.symbol} (about ${usdText(r.capUsd)})`;

/** The worst case, in plain words: the cap, what it is worth now (when the price is known) and that revoking is one tap. */
export function worstCaseText(symbol: string, capUnits: number, priceUsd: number | null | undefined): string {
  const worth = priceUsd != null && Number.isFinite(priceUsd) && priceUsd > 0 ? ` (about ${usdText(capUnits * priceUsd)} now)` : "";
  return `Worst case if the agent key were stolen: at most ${unitsText(capUnits)} ${symbol}${worth}, and you can revoke in one tap.`;
}

/** The one line about Phantom's red warning, with the cap in it. */
export function phantomLine(rows: PreviewRow[]): string {
  return `Phantom shows a red warning for any spending permission; this one is capped at ${rows.map(capText).join(" and ")}, and you can revoke it any time here.`;
}
