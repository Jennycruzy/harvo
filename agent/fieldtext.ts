/** How a stored CoinGecko field is shown. The record keeps what CoinGecko sent; only the wording changes. */
export function fieldText(key: string, value: unknown): { label: string; text: string } {
  if (key === "isHoneypot") {
    if (value === "yes") return { label: "Honeypot flag", text: "CoinGecko flags this coin as a honeypot" };
    if (value === "no") return { label: "Honeypot flag", text: "CoinGecko does not flag this coin as a honeypot" };
    return { label: "Honeypot flag", text: "CoinGecko gives no honeypot flag for this coin" };
  }
  return { label: key, text: typeof value === "object" && value !== null ? JSON.stringify(value) : String(value) };
}
