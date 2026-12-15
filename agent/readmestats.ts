import type { Stats } from "./record.js";

export const STATS_START = "<!-- stats:start -->";
export const STATS_END = "<!-- stats:end -->";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The "Record so far" numbers, from `stats` only. `at` is the moment they were read. */
export function statsBlock(s: Stats, at: Date): string {
  const when = `${at.getUTCDate()} ${at.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} ${at.getUTCFullYear()} (${at.toISOString().slice(11, 16)} UTC)`;
  const harvests = `${s.harvests} ${s.harvests === 1 ? "harvest" : "harvests"} that booked a loss${s.testHarvests ? `, plus ${s.testHarvests} setup-day ${s.testHarvests === 1 ? "test" : "tests"} (no loss booked)` : ""}`;
  return [
    STATS_START,
    `From \`npm run stats\`, on ${when}, read from the published run files:`,
    "",
    "| | |",
    "|---|---|",
    `| Slots run | ${s.slotsRun} |`,
    `| Harvests | ${harvests} |`,
    `| Receipts | ${s.receipts} of ${s.runs} runs anchored on chain (by their own memo or a repair memo from a later run) |`,
    `| Missed slots | ${s.missed} |`,
    `| Loss booked | ${money(s.lossBookedUsd)} |`,
    "",
    "The live count is on [/app/runs](https://useharvo.vercel.app/app/runs).",
    STATS_END,
  ].join("\n");
}

/** Put the block between the markers, leaving everything else in the README as it is. Throws when the markers are missing. */
export function replaceStats(readme: string, block: string): string {
  const a = readme.indexOf(STATS_START);
  const b = readme.indexOf(STATS_END);
  if (a < 0 || b < a) throw new Error(`README needs ${STATS_START} and ${STATS_END}`);
  return readme.slice(0, a) + block + readme.slice(b + STATS_END.length);
}
