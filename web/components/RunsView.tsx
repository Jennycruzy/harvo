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
import { isTestHarvest } from "@agent/decide";
import { testNote } from "@agent/receipts";
import { Attribution } from "@/components/Attribution";
import { DayStrip } from "@/components/DayStrip";
import { loadAllRuns, loadIndex } from "@/lib/server/data";
import { BUDGET_WHY, TOPUP_LINE } from "@agent/topup";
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
  const runs = (await loadAllRuns(300)).reverse();
  const index = await loadIndex().catch(() => ({ runs: [] }));
  const coins = runs.flatMap((r) => r.owners.flatMap((o) => o.coins));
  const allHarvests = coins.filter((c) => c.code === "HARVESTED");
  const harvests = allHarvests.filter((c) => !isTestHarvest(c));
  const tests = allHarvests.length - harvests.length;
  const receipts = await receiptsFor([...runs].reverse());
  const anchored = [...receipts.values()].filter((r) => r.kind !== "none").length;
  const missed = runs.filter((r) => r.alerts?.includes("MISSED")).length;
  const loss = harvests.reduce((s, c) => s + Number(c.numbers.lossUsd ?? 0), 0);

  const keep = (r: (typeof runs)[number]) => {
    const cs = r.owners.flatMap((o) => o.coins);
    if (f === "harvested") return cs.some((c) => c.code === "HARVESTED");
    if (f === "missed") return r.alerts?.includes("MISSED");
    if (f === "failed") return cs.some((c) => c.code === "FAILED_RPC" || c.code === "DROPPED" || c.code.startsWith("SIM_FAILED"));
    if (f === "skipped") return !r.alerts?.includes("MISSED") && cs.length > 0 && !cs.some((c) => c.code === "HARVESTED");
    return true;
  };
  const shown = runs.filter(keep).filter((r) => !day || r.slot.startsWith(day));
  const lossText = lossTotalText(loss);
  const states = await statesFor(shown).catch(() => ({}));
  // One day asked for by address shows in full; the main list keeps two days in full and folds older days to a line each.
  const blocks = day ? blocksOf(shown) : listBlocks(shown);
  // The long budget explanation is shown once, on the first card that has it; the others get the short line.
  const firstBudget = blocks.flatMap((b) => (b.kind === "run" ? [b.run] : [])).find((r) => r.owners.some((o) => o.coins.some((c) => c.code === "BUDGET_SPENT")))?.n;
  // On the main list every group stays folded, so the page does not grow as the day fills; a day page opens its first group.
  const firstQuiet = blocks.findIndex((b) => b.kind === "quiet");

  return (
    <Page title={day ? `Every run on ${day}` : "Every run"} lead="Every slot is published, including the ones where nothing happened. Counters come from the run files only.">
      {runs[0] ? <p className="mb-4 font-semibold" data-testid="agent-status">{agentStatus(runs[0])}</p> : null}
      <dl className="num grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[
          ["Slots run", runs.length - missed],
          [harvests.length === 1 ? "Harvest" : "Harvests", harvests.length],
          ["Receipts", `${anchored} of ${runs.length}`],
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
      {runs.some((r) => r.owners.some((o) => o.coins.some((c) => c.code === "BUDGET_SPENT"))) ? <p className="mt-3 text-sm" data-testid="budget-note">{TOPUP_LINE} {BUDGET_WHY}</p> : null}
      <p className="mt-3 text-sm" data-testid="sample-line">Real wallets so far are small; on {SAMPLE_WALLETS[0]!.label.toLowerCase()} the same checks would book {usd(SAMPLE_WALLETS[0]!.bookedUsd)} (simulated).</p>
      <WatchedLine className="mt-2 text-sm" />
      <section aria-label="The last day of checks" className="field mt-6 p-6 sm:p-9">
        <h2 className="text-2xl font-black tracking-tight">The last day, one bar per check</h2>
        <div className="mt-8"><DayStrip runs={index.runs} /></div>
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
        {shown.length === 0 ? <p className="card">No runs match this filter yet.</p> : blocks.map((b, i) => (b.kind === "day" ? <p key={b.day} className="card-line" data-day-line><Link href={`/app/runs?day=${b.day}`} className="font-semibold">{dayLineText(b)}</Link></p> : b.kind === "run" ? <RunCard key={b.run.n} run={b.run} states={states} budgetNote={b.run.n === firstBudget} /> : <QuietRuns key={`${b.day}-${b.runs[0]!.n}`} day={b.day} runs={b.runs} open={Boolean(day) && i === firstQuiet} receipts={receipts} />))}
      </div>
      <div className="mt-8"><Attribution /></div>
    </Page>
  );
}
