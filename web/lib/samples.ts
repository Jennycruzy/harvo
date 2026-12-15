/** Public wallets whose dry run passed every check with the biggest loss, found by scripts/find-samples.ts reading CoinGecko wallet data on 2026-12-15. Read only. Labels are neutral because the coin the simulation picks can change as prices move. */
export const SAMPLES_PICKED = "2026-12-15";

export const SAMPLE_WALLETS: Array<{ label: string; address: string; bookedUsd: number }> = [
  { label: "Sample wallet 1", address: "4Pz3xn96MqBtRKi5AzACMK1SdNWETPGu8YZvarrxQYcY", bookedUsd: 5014.69 },
  { label: "Sample wallet 2", address: "BPiunxZKqnVjfyGwxEGDJ8fo2Anc9KZW2w81gpbPRJV3", bookedUsd: 4929.75 },
  { label: "Sample wallet 3", address: "EcDFY8Vfiv1J1PNr94tkUf4q3sxEj16BDRxK3YcnhKBE", bookedUsd: 3790.56 },
];

/** The biggest sample wallet's coins below cost (units, average cost total, value now, loss), read on 2026-12-15.
 * Shown on the landing page as a labelled simulation: nothing is sent. The address is not shown. */
export const HERO_COINS: Array<{ symbol: string; units: number; paidUsd: number; nowUsd: number; lossUsd: number; heldUnits?: number; boughtBackUnits?: number; keptUnits?: number; costPct?: number }> = [
  { symbol: "Bonk", units: 484080662.77, paidUsd: 5884.1, nowUsd: 869.407, lossUsd: 5014.69, heldUnits: 1139951171.04, boughtBackUnits: 481892218.37, keptUnits: 1137750290.51, costPct: 0.452083 },
];
