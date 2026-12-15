/** Coin amounts for reading: at most 2 decimals from 1 up, 4 significant digits below 1. Full precision stays in "All the numbers". */
export function unitsShort(n: number): string {
  if (!Number.isFinite(n)) return "unknown";
  const abs = Math.abs(n);
  if (abs >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs === 0) return "0";
  return Number(n.toPrecision(4)).toLocaleString("en-US", { maximumFractionDigits: 20 });
}
