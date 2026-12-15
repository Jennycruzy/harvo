import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import type { RunFile } from "@agent/record";
import { latestLandedHarvest } from "@agent/landed";
import { Page } from "@/components/Shell";
import { RunStory } from "@/components/RunStory";
import { Attribution } from "@/components/Attribution";
import { loadAllRuns, loadIndex, loadRun } from "@/lib/server/data";
import { receiptsFor } from "@/lib/server/receipts";
import { holderHarvestRun } from "@/lib/server/holder";
import { statesFor } from "@/lib/server/landing";
import { utcStamp } from "@/lib/format";
import { decimalsFor } from "@/lib/server/decimals";

export const dynamic = "force-dynamic";

const bundled = (name: string): RunFile | null => {
  const p = join(process.cwd(), "public", "replay", name);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as RunFile) : null;
};

/**
 * The newest real harvest that landed, read from the record; the copy bundled with the site is
 * used when the record cannot be reached. The setup-day test is the other bundled file.
 */
async function recorded(setup: boolean): Promise<RunFile | null> {
  if (setup) return bundled("setup-test.json");
  try {
    const holder = await holderHarvestRun();
    if (holder) return holder;
    const pick = latestLandedHarvest((await loadIndex()).runs);
    const live = pick ? await loadRun(pick.n) : null;
    if (live) return live;
  } catch {
    /* fall back to the bundled copy */
  }
  return bundled("latest.json") ?? bundled("setup-test.json");
}

export default async function Replay({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const setup = (await searchParams).run === "setup";
  const run = await recorded(setup);
  const isSetup = run ? run.n <= 8 : false;
  return (
    <Page title="Replay a recorded run" lead={isSetup ? "The setup-day test, step by step, with the numbers the agent saw." : "The latest real harvest on a real holder's wallet, step by step, with the numbers the agent saw."}>
      {run ? (
        <>
          <p className="banner banner-rec">RECORDED {utcStamp(run.slot)}. This is a saved run, not live data.</p>
          <p className="mt-3 text-sm text-muted">
            {isSetup ? (
              <>Run {run.n} is the setup-day test: it was started by hand to prove the flow and booked no loss. <Link href="/app/replay">Replay the latest real harvest</Link>.</>
            ) : (
              <>Run {run.n}, the latest harvest that landed on chain for a real holder's wallet. <Link href="/app/replay?run=setup">Replay the setup-day test</Link> (run 1, started by hand, no loss booked).</>
            )}
          </p>
          <ol className="mt-6 grid gap-3 sm:grid-cols-5" aria-label="Steps of a run">
            {["Read the numbers from CoinGecko", "Get the swap quotes and compare prices", "Simulate on mainnet and run seven checks", "Send one transaction", "Publish the record and the receipt"].map((t, i) => (
              <li key={t} className="card text-sm"><span className="num font-bold text-green-ink">Step {i + 1}</span><br />{t}</li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-muted">A copy of this run file is bundled with the site, so it reads the same with no connection to the live record. To check it, <a href="/app/verify">verify the record</a>.</p>
          <div className="mt-6"><RunStory run={run} recorded decimals={await decimalsFor(run)} states={await statesFor([run])} receipt={(await receiptsFor(await loadAllRuns(1000).catch(() => [run]))).get(run.n)} /></div>
        </>
      ) : (
        <p className="card">No run has been published yet, so there is nothing to replay.</p>
      )}
      <div className="mt-6"><Attribution /></div>
    </Page>
  );
}
