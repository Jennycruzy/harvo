import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { RunFile } from "@agent/record";
import { Page } from "@/components/Shell";
import { RunStory } from "@/components/RunStory";
import { Attribution } from "@/components/Attribution";
import { loadIndex, loadRun } from "@/lib/server/data";
import { utcStamp } from "@/lib/format";
import { decimalsFor } from "@/lib/server/decimals";

export const dynamic = "force-dynamic";

/** A recorded run is bundled with the site so it can be read with no network to the data feed. */
async function recorded(): Promise<RunFile | null> {
  const bundled = join(process.cwd(), "public", "replay", "run.json");
  if (existsSync(bundled)) return JSON.parse(readFileSync(bundled, "utf8")) as RunFile;
  const idx = await loadIndex();
  const pick = [...idx.runs].reverse().find((r) => r.harvested > 0) ?? idx.runs.at(-1);
  return pick ? loadRun(pick.n) : null;
}

export default async function Replay() {
  const run = await recorded();
  return (
    <Page title="Replay a recorded run" lead="One real run, step by step, with the numbers the agent saw.">
      {run ? (
        <>
          <p className="banner banner-rec">RECORDED {utcStamp(run.slot)}. This is a saved run, not live data.</p>
          <ol className="mt-6 grid gap-3 sm:grid-cols-5" aria-label="Steps of a run">
            {["Read the numbers from CoinGecko", "Get the swap quotes and compare prices", "Simulate on mainnet and run seven checks", "Send one transaction", "Publish the record and the receipt"].map((t, i) => (
              <li key={t} className="card text-sm"><span className="num font-bold text-green-ink">Step {i + 1}</span><br />{t}</li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-muted">This run file is bundled with the site, so it reads the same with no connection to the live record. To check it, <a href="/app/verify">verify the record</a>.</p>
          <div className="mt-6"><RunStory run={run} recorded decimals={await decimalsFor(run)} /></div>
        </>
      ) : (
        <p className="card">No run has been published yet, so there is nothing to replay.</p>
      )}
      <div className="mt-6"><Attribution /></div>
    </Page>
  );
}
