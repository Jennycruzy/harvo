import { usd } from "@/lib/format";
import { WatchedLine } from "@/components/WatchedLine";
import { SAMPLE_WALLETS } from "@/lib/samples";
import Link from "next/link";
import { Page } from "@/components/Shell";
import { RunCard } from "@/components/RunCard";
import { QuietRuns } from "@/components/QuietRuns";
import { blocksOf, dayLineText, listBlocks } from "@agent/runlines";
import { TIMER_NOTE } from "@agent/runkind";
import { statesFor } from "@/lib/server/landing";
import { receiptsFor } from "@/lib/server/receipts";
import { counters, harvestCounts, testNote } from "@agent/receipts";
import { Attribution } from "@/components/Attribution";
import { ShowMore } from "@/components/ShowMore";
import { DayStrip } from "@/components/DayStrip";
import { loadEntries, loadSnapshot } from "@/lib/server/data";
import { entryMatches, listEntries } from "@agent/pick";
import { agentStatus } from "@agent/agentstatus";
import { lossTotalText } from "@agent/nextcheck";

export const RUN_FILTERS = ["harvested", "skipped", "failed", "missed"] as const;

const filters = [
  ["all", "All"],
  ["harvested", "Harvested"],
  ["skipped", "Skipped"],
  ["failed", "Failed"],
  ["missed", "Missed"],
] as const;

/** The runs page for one filter. Both routes that show it are cached and refreshed in the background. */
export async function RunsView({ f = "all", day }: { f?: string; day?: string }) {
  const snap = await loadSnapshot();
  const { index } = snap;
  const newest = snap.runs.at(-1);
  // Every total comes from the whole index, so nothing drops out of them as the record grows.
  const { real: harvests, tests } = harvestCounts(index);
  const missed = index.filter((e) => e.missed).length;
  const loss = index.reduce((s, e) => s + e.lossUsd, 0);

  // The list reads only the runs it draws in full; older days are counted from the index.
  const matching = [...index].reverse().filter((e) => entryMatches(e, f));
  const ofDay = day ? matching.filter((e) => e.slot.startsWith(day)) : [];
  const dayBefore = day ? matching.find((e) => e.slot.slice(0, 10) < day) : undefined;
  const shown = await loadEntries(day ? ofDay : listEntries(matching));
  const known = new Map([...snap.runs, ...shown].map((r) => [r.n, r]));
  const receipts = await receiptsFor([...known.values()].sort((a, b) => a.n - b.n));
  const { runs: counted, anchored } = counters(index, snap.runs, receipts);
  const lossText = lossTotalText(loss);
  const states = await statesFor(shown).catch(() => ({}));
  // One day asked for by address shows in full; the main list keeps two days in full and folds older days to a line each.
  const blocks = day ? blocksOf(shown, dayBefore ? (await loadEntries([dayBefore]))[0] : undefined) : listBlocks(shown, 2, matching);
  // The long budget explanation is shown once, on the first card that has it; the others get the short line.
  const firstBudget = blocks.flatMap((b) => (b.kind === "run" ? [b.run] : [])).find((r) => r.owners.some((o) => o.coins.some((c) => c.code === "BUDGET_SPENT")))?.n;
  // On the main list every group stays folded, so the page does not grow as the day fills; a day page opens its first group.
  const firstQuiet = blocks.findIndex((b) => b.kind === "quiet");

  return (
    <Page title={day ? `Every run on ${day}` : "Every run"} lead="Every slot is published, including the ones where nothing happened. Counters come from the run files only.">
      {newest ? <p className="mb-4 font-semibold" data-testid="agent-status">{agentStatus(newest)}</p> : null}
      <dl className="num grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[
          ["Slots run", index.length - missed],
          [harvests === 1 ? "Harvest" : "Harvests", harvests],
          ["Receipts", `${anchored} of ${counted}`],
          ["Missed", missed],
          ["Loss booked", lossText.value],
        ].map(([k, v]) => (
          <div key={String(k)} className="card">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="text-4xl font-black tracking-tight">{v}</dd>
            {k === "Loss booked" && lossText.note ? <p className="mt-1 text-sm text-muted">{lossText.note}</p> : null}
            {typeof k === "string" && /^Harvests?$/.test(k) && testNote(tests) ? <p className="mt-1 text-sm text-muted">{testNote(tests)}</p> : null}
            {k === "Receipts" ? <p className="mt-1 text-sm text-muted">runs anchored on chain, by their own memo or a repair</p> : null}
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm" data-testid="sample-line">The same checks on {SAMPLE_WALLETS[0]!.label.toLowerCase()} would book {usd(SAMPLE_WALLETS[0]!.bookedUsd)} (simulated).</p>
      <WatchedLine className="mt-2 text-sm" />
      <section aria-label="The last day of checks" className="field mt-6 p-6 sm:p-9">
        <h2 className="text-2xl font-black tracking-tight">The last day, one bar per check</h2>
        <div className="mt-8"><DayStrip runs={index} /></div>
      </section>
      <nav aria-label="Filter runs" className="mt-6 flex flex-wrap gap-2">
        {filters.map(([k, label]) => (
          <Link key={k} href={k === "all" ? "/app/runs" : `/app/runs?f=${k}`} className={`btn ${f === k ? "" : "btn-quiet"}`} aria-current={f === k ? "page" : undefined}>
            {label}
          </Link>
        ))}
        <a className="btn btn-quiet" href="/api/export">Export losses (CSV)</a>
      </nav>
      <p className="mt-2 text-sm text-muted">{TIMER_NOTE} A run whose receipt did not land the first time was posted again by a later run, and verify says so.</p>
      <p className="mt-2 text-sm text-muted">The CSV has one row per harvest that landed: units sold, proceeds, cost basis, loss, units bought back, the new basis and the date the new holding period starts. It is for your records. It is not a tax form.</p>
      <div className="mt-6 space-y-4">
        {shown.length === 0 ? <p className="card">No runs match this filter yet.</p> : <ShowMore key={`${f}-${day ?? ""}`} first={day ? blocks.length : Math.max(8, blocks.findIndex((b) => b.kind === "day") + 3)} step={10} items={blocks.map((b, i) => (b.kind === "day" ? <p key={b.day} className="card-line" data-day-line><Link href={`/app/runs?day=${b.day}`} className="font-semibold">{dayLineText(b)}</Link></p> : b.kind === "run" ? <RunCard key={b.run.n} run={b.run} states={states} budgetNote={b.run.n === firstBudget} /> : <QuietRuns key={`${b.day}-${b.runs[0]!.n}`} day={b.day} runs={b.runs} open={Boolean(day) && i === firstQuiet} receipts={receipts} />))} />}
      </div>
      <div className="mt-8"><Attribution /></div>
    </Page>
  );
}
