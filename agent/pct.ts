/** A number with fixed decimals, where a value that rounds to zero is written 0.00 and never -0.00. */
export function fixed(n: number, dp = 2): string {
  const s = n.toFixed(dp);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

/** A percent for display: 0.50%, 0.00% (never -0.00%). */
export const pctText = (n: number, dp = 2): string => `${fixed(n, dp)}%`;
