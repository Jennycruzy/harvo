/**
 * Categories too wide to make two coins similar: almost every Solana coin is in them. A twin must share a category that is
 * not one of these, such as "Dog-Themed Coins" or "Cat-Themed Coins".
 */
const BROAD = [/^meme$/i, /^memecoins?$/i, /ecosystem$/i, /portfolio/i, /capital/i, /^made in /i, /^alleged sec/i, /^layer ?[12]/i, /smart contract/i, /^solana meme/i, /^pump\.?fun/i, /^(binance|coinbase|okx|bybit|robinhood)\b/i, /index$/i, /^governance$/i, /^defi$/i, /^trending/i];
export const isBroadCategory = (name: string): boolean => BROAD.some((re) => re.test(name.trim()));

/** The specific category two coins share, from their CoinGecko category names; null when they share only broad ones or none. */
export function sharedCategory(own: string[], other: string[]): string | null {
  const theirs = new Set(other.map((c) => c.trim().toLowerCase()));
  return own.find((c) => theirs.has(c.trim().toLowerCase()) && !isBroadCategory(c)) ?? null;
}
