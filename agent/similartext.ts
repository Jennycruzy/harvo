import { isBroadCategory } from "./categories.js";
import type { Rejected } from "./similar.js";

/** What to say when no similar coin was found: why there is none, and which check stopped the deepest candidates. */
export function noSimilarText(symbol: string, categories: string[] | undefined, rejected: Rejected[] | undefined, own?: string[]): { line: string; items: string[] } {
  const close = (rejected ?? []).filter((x) => x.kind === "category").slice(0, 3);
  if (close.length) {
    const specific = (own ?? []).filter((c) => !isBroadCategory(c)).slice(0, 3);
    return {
      line: `No close match for ${symbol}. ${specific.length ? `Its specific CoinGecko ${specific.length === 1 ? "category is" : "categories are"} ${specific.join(", ")}.` : "CoinGecko lists no specific category for it."} The coins found passed the token check but share only broad categories with it, so none is shown:`,
      items: close.map((x) => `${x.symbol}: pool ${`$${x.reserveUsd.toLocaleString("en-US")}`}, shares no specific category`),
    };
  }
  const cats = categories ?? [];
  if (cats.length === 0) return { line: `CoinGecko lists no category for ${symbol}, so there is no group of similar coins to search.`, items: [] };
  const names = cats.map((c) => c.replaceAll("-", " ")).join(" and ");
  const top = (rejected ?? []).slice(0, 3);
  if (top.length === 0) return { line: `No other coin was found in ${symbol}'s CoinGecko ${cats.length === 1 ? "category" : "categories"} (${names}).`, items: [] };
  return {
    line: `No similar coin in ${symbol}'s CoinGecko ${cats.length === 1 ? "category" : "categories"} (${names}) passed. The deepest ${top.length === 1 ? "candidate was" : `${top.length} candidates were`} stopped like this:`,
    items: top.map((x) => `${x.symbol}: ${x.why}`),
  };
}
