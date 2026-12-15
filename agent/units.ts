/** Coin amounts for reading: at most 2 decimals from 1 up, 4 significant digits below 1. Full precision stays in "All the numbers". */
export function unitsShort(n: number): string {
  if (!Number.isFinite(n)) return "unknown";
  const abs = Math.abs(n);
  if (abs >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs === 0) return "0";
  return Number(n.toPrecision(4)).toLocaleString("en-US", { maximumFractionDigits: 20 });
}

/** A dollar figure without the sign, with thousands commas: 7,129.79, and enough digits to read a small price: 0.0000180. */
export function dollarFigure(n: number): string {
  if (!Number.isFinite(n)) return "unknown";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1) return `${sign}${abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (abs === 0) return "0.00";
  return `${sign}${abs.toFixed(Math.min(10, -Math.floor(Math.log10(abs)) + 2))}`;
}
