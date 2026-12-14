export type Candle = [number, number, number, number, number, number];

export interface DipWindow {
  /** Hourly candles that were used. */
  hours: number;
  /** Biggest fall from a high to a later low inside the last 24 hours. */
  drop: { pct: number; highUsd: number; highAt: string; lowUsd: number; lowAt: string; minutes: number } | null;
  /** Median gap between the high and the low of each of the last whole days, in percent of the low. */
  medianDailyRangePct: number | null;
  days: number;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** The shape of the recent dips, from hourly candles. Pure: the same candles always give the same numbers. */
export function dipWindow(list: Candle[], now: Date = new Date()): DipWindow {
  const candles = [...list].filter((c) => c.every((x) => Number.isFinite(x)) && c[2] > 0 && c[3] > 0).sort((a, b) => a[0] - b[0]);
  const cut = now.getTime() / 1000 - 24 * 3600;
  const recent = candles.filter((c) => c[0] >= cut);

  // Largest fall from a high to a LOWER low that came later, over the last 24 hours.
  let best: DipWindow["drop"] = null;
  let peak: { high: number; at: number } | null = null;
  for (const c of recent) {
    if (peak && c[3] < peak.high) {
      const pct = ((peak.high - c[3]) / peak.high) * 100;
      if (!best || pct > best.pct) {
        best = { pct, highUsd: peak.high, highAt: new Date(peak.at * 1000).toISOString(), lowUsd: c[3], lowAt: new Date(c[0] * 1000).toISOString(), minutes: Math.round((c[0] - peak.at) / 60) };
      }
    }
    if (!peak || c[2] > peak.high) peak = { high: c[2], at: c[0] };
  }

  const byDay = new Map<string, { hi: number; lo: number; n: number }>();
  for (const c of candles) {
    const day = new Date(c[0] * 1000).toISOString().slice(0, 10);
    const d = byDay.get(day) ?? { hi: 0, lo: Infinity, n: 0 };
    byDay.set(day, { hi: Math.max(d.hi, c[2]), lo: Math.min(d.lo, c[3]), n: d.n + 1 });
  }
  const todayKey = now.toISOString().slice(0, 10);
  const full = [...byDay].filter(([k, d]) => k !== todayKey && d.n >= 8).map(([, d]) => ((d.hi - d.lo) / d.lo) * 100);
  return { hours: candles.length, drop: best, medianDailyRangePct: full.length ? median(full) : null, days: full.length };
}

/** How many hourly candles are read for a pool: 7 days. Six of those days are whole, so the range is a median over up to six days. */
export const CANDLE_HOURS = 168;

/** The one way the daily range is written, on the landing page, the dry run and in the reasons. */
export const rangeLead = (days: number): string =>
  `Over the last ${days} whole ${days === 1 ? "day" : "days"} (hourly CoinGecko candles) the median gap between a day's high and low`;

export const rangeText = (pct: number, days: number): string => `${rangeLead(days)} was ${pct.toFixed(1)}%`;
