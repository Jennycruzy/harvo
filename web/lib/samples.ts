/** Public wallets whose dry run passed every check with the biggest loss, found by scripts/find-samples.ts reading CoinGecko wallet data on 2026-12-15. Read only. Labels are neutral because the coin the simulation picks can change as prices move. */
export const SAMPLES_PICKED = "2026-12-15";

export const SAMPLE_WALLETS: Array<{ label: string; address: string; bookedUsd: number }> = [
  { label: "Sample wallet 1", address: "MfDuWeqSHEqTFVYZ7LoexgAK9dxk7cy4DFJWjWMGVWa", bookedUsd: 7116.74 },
  { label: "Sample wallet 2", address: "4Pz3xn96MqBtRKi5AzACMK1SdNWETPGu8YZvarrxQYcY", bookedUsd: 5018.11 },
  { label: "Sample wallet 3", address: "BPiunxZKqnVjfyGwxEGDJ8fo2Anc9KZW2w81gpbPRJV3", bookedUsd: 4931.92 },
];

/** The biggest sample wallet's coins below cost (units, average cost total, value now, loss), read on 2026-12-15.
 * Shown on the landing page as a labelled simulation: nothing is sent. The address is not shown. */
export const HERO_COINS: Array<{ symbol: string; units: number; paidUsd: number; nowUsd: number; lossUsd: number }> = [
  { symbol: "WETH", units: 9.74, paidUsd: 24418.38, nowUsd: 13507.8, lossUsd: 10910.56 },
  { symbol: "Bonk", units: 484192542.1, paidUsd: 7971.29, nowUsd: 859.275, lossUsd: 7112.01 },
];
