import type { DryRunResult } from "./dryrun.js";

/** Coins people keep. Sample wallets are picked on a loss in one of these. */
export const KEPT_COINS: Array<{ symbol: string; mint: string }> = [
  { symbol: "WIF", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" },
  { symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { symbol: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { symbol: "POPCAT", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr" },
  { symbol: "PYTH", mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3" },
  { symbol: "RAY", mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R" },
  { symbol: "JTO", mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL" },
];

export interface SampleRow {
  symbol: string;
  units: number;
  paidUsd: number;
  nowUsd: number;
  lossUsd: number;
  /** Only on the landing picture's coin, from the saved dry run: what the wallet holds, what comes back after the round trip's cost, what is left, and that cost. */
  heldUnits?: number;
  boughtBackUnits?: number;
  keptUnits?: number;
  costPct?: number;
}

export interface SamplePick {
  address: string;
  /** The coin the dry run would harvest, and the loss the simulated harvest would book. */
  symbol: string;
  lossUsd: number;
  /** Every coin below cost in the wallet, biggest loss first. */
  rows: SampleRow[];
  /** The rows the landing picture shows: each one's own simulation passed, and the loss is what that simulation would book. */
  hero?: SampleRow[];
}

/** The biggest passing wallets whose picked coin is one people keep, one per wallet. */
export function rankSamples(found: SamplePick[], keep = 3): SamplePick[] {
  const kept = new Set(KEPT_COINS.map((c) => c.symbol.toUpperCase()));
  const seen = new Set<string>();
  return [...found]
    .filter((s) => kept.has(s.symbol.toUpperCase()))
    .sort((a, b) => b.lossUsd - a.lossUsd)
    .filter((s) => (seen.has(s.address) ? false : (seen.add(s.address), true)))
    .slice(0, keep);
}

/** The landing picture's coins: the six biggest losses of the biggest sample, as read. */
export const heroRows = (s: SamplePick): SampleRow[] => (s.hero ?? s.rows).slice(0, 6);

/** A row cut down to the part a simulated harvest would actually sell: units, cost and value scale together. */
export function bookedRow(row: SampleRow, bookedUsd: number): SampleRow {
  const f = row.lossUsd > 0 ? Math.min(1, bookedUsd / row.lossUsd) : 0;
  return { symbol: row.symbol, units: row.units * f, paidUsd: row.paidUsd * f, nowUsd: row.nowUsd * f, lossUsd: bookedUsd };
}

const r2 = (n: number) => Number(n.toFixed(2));
const r4 = (n: number) => Number(n.toPrecision(6));

/** The text of web/lib/samples.ts for these picks. `picked` is the date they were read, as YYYY-MM-DD. */
export function samplesFile(picks: SamplePick[], picked: string): string {
  const hero = heroRows(picks[0]!);
  return `/** Public wallets whose dry run passed every check with the biggest loss, found by scripts/find-samples.ts reading CoinGecko wallet data on ${picked}. Read only. Labels are neutral because the coin the simulation picks can change as prices move. */
export const SAMPLES_PICKED = "${picked}";

export const SAMPLE_WALLETS: Array<{ label: string; address: string; bookedUsd: number }> = [
${picks.map((p, i) => `  { label: "Sample wallet ${i + 1}", address: "${p.address}", bookedUsd: ${r2(p.lossUsd)} },`).join("\n")}
];

/** The biggest sample wallet's coins below cost (units, average cost total, value now, loss), read on ${picked}.
 * Shown on the landing page as a labelled simulation: nothing is sent. The address is not shown. */
export const HERO_COINS: Array<{ symbol: string; units: number; paidUsd: number; nowUsd: number; lossUsd: number; heldUnits?: number; boughtBackUnits?: number; keptUnits?: number; costPct?: number }> = [
${hero.map((c) => `  { symbol: ${JSON.stringify(c.symbol)}, units: ${r2(c.units)}, paidUsd: ${r2(c.paidUsd)}, nowUsd: ${r4(c.nowUsd)}, lossUsd: ${r2(c.lossUsd)}${c.heldUnits !== undefined ? `, heldUnits: ${r2(c.heldUnits)}, boughtBackUnits: ${r2(c.boughtBackUnits ?? c.units)}, keptUnits: ${r2(c.keptUnits ?? c.heldUnits)}, costPct: ${r4(c.costPct ?? 0)}` : ""} },`).join("\n")}
];
`;
}

/**
 * The landing picture's coin, taken from the dry-run result the dry-run page shows for the same wallet: the coin that was
 * picked and passed every check, cut down to the part the simulation sells. Nothing else is shown, so the picture and the
 * page can never disagree. Empty when the wallet did not pass.
 */
export function heroFromResult(r: DryRunResult): SampleRow[] {
  const n = r.outcome?.numbers ?? {};
  const checks = r.harvest?.checks ?? [];
  if (!r.canHarvest || !r.picked || !checks.length || !checks.every((c) => c.pass)) return [];
  const units = Number(n.units);
  const avg = Number(n.avgCostUsd);
  const value = Number(n.valueUsd);
  const loss = Number(n.lossUsd);
  if (![units, avg, value, loss].every(Number.isFinite)) return [];
  const row: SampleRow = { symbol: r.picked.symbol, units, paidUsd: units * avg, nowUsd: value, lossUsd: loss };
  // What the same simulation says came back and what is left, so the picture can show the cost of the round trip.
  const scale = 10 ** r.picked.decimals;
  const back = Number(r.harvest?.quote?.leg2?.out);
  const kept = Number(r.harvest?.after?.ownerUnits);
  const cost = Number(r.harvest?.quote?.costPct);
  if ([back, kept, cost].every(Number.isFinite)) Object.assign(row, { heldUnits: r.picked.units, boughtBackUnits: back / scale, keptUnits: kept / scale, costPct: cost });
  return [row];
}

/** A sample pick built from one saved dry-run result, so the hero, the runs-page line and the dry-run page agree. */
export function pickFromResult(address: string, r: DryRunResult): SamplePick {
  return {
    address,
    symbol: r.picked?.symbol ?? "",
    lossUsd: Number(r.outcome?.numbers.lossUsd ?? 0),
    rows: r.portfolio.rows.map((x) => ({ symbol: x.symbol, units: x.units, paidUsd: x.units * x.avgCostUsd, nowUsd: x.valueUsd, lossUsd: x.lossUsd })),
    hero: heroFromResult(r),
  };
}
