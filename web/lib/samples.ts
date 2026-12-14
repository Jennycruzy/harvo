/** Public wallets that hold fallen coins, found by reading CoinGecko wallet data on 2026-12-13. Read only. Labels are neutral because the coin the simulation picks can change as prices move. */
export const SAMPLE_WALLETS: Array<{ label: string; address: string }> = [
  { label: "Sample wallet 1", address: "DCAKuApAuZtVNYLk3KTAVW9GLWVvPbnb5CxxRRmVgcTr" },
  { label: "Sample wallet 2", address: "JD38n7ynKYcgPpF7k1BhXEeREu1KqptU93fVGy3S624k" },
  { label: "Sample wallet 3", address: "EccxYg7rViwYfn9EMoNu7sUaV82QGyFt6ewiQaH1GYjv" },
];

/** One real wallet's coins below cost (units, average cost total, value now, loss), read from CoinGecko wallet PnL on 2026-12-13.
 * Shown on the landing page as a labelled simulation: nothing is sent. The address is not shown. */
export const HERO_COINS: Array<{ symbol: string; units: number; paidUsd: number; nowUsd: number; lossUsd: number }> = [
  { symbol: "BWED", units: 12218.2, paidUsd: 9.6, nowUsd: 0.0327, lossUsd: 9.57 },
  { symbol: "Bagy", units: 94466.59, paidUsd: 9.61, nowUsd: 0.1632, lossUsd: 9.44 },
  { symbol: "Synthia", units: 8751.86, paidUsd: 8.45, nowUsd: 0.1055, lossUsd: 8.34 },
  { symbol: "REAL", units: 3860.02, paidUsd: 5.6, nowUsd: 0.0699, lossUsd: 5.53 },
  { symbol: "CROW", units: 10901.98, paidUsd: 5.04, nowUsd: 0.0253, lossUsd: 5.01 },
  { symbol: "FRENCH", units: 4148.24, paidUsd: 4.87, nowUsd: 0.0124, lossUsd: 4.86 },
];
