import type { Rejected } from "./similar.js";

/** What to say when no similar coin was found: why there is none, and which check stopped the deepest candidates. */
export function noSimilarText(symbol: string, categories: string[] | undefined, rejected: Rejected[] | undefined): { line: string; items: string[] } {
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
