import Link from "next/link";
import { ownWork, ownWorkText } from "@agent/ownwork";
import { loadHarvestRuns } from "@/lib/server/data";
import { statesFor } from "@/lib/server/landing";

/** One line on what the agent did by itself, with a link to each run. Shows nothing when there is none or the record cannot be read. */
export async function OwnWork() {
  let w;
  try {
    const runs = await loadHarvestRuns();
    w = ownWork(runs, await statesFor(runs));
  } catch {
    return null;
  }
  if (!w.coins.length) return null;
  return (
    <p className="own-work mt-4 text-[15px] font-semibold text-ink" data-testid="own-work">
      {ownWorkText(w)}.{" "}
      <span className="font-normal text-muted">
        {w.runs.map((n, i) => (
          <span key={n}>{i ? ", " : ""}<Link href={`/app/runs/${n}`}>run {n}</Link></span>
        ))}
      </span>
    </p>
  );
}
