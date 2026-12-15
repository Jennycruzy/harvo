import Link from "next/link";
import { ownWork, ownWorkParts } from "@agent/ownwork";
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
  const parts = ownWorkParts(w);
  const n = w.coins.length;
  return (
    <p className="own-work mt-4 text-[15px] font-semibold text-ink" data-testid="own-work">
      Harvested on its own {n} {n === 1 ? "time" : "times"}:{" "}
      {parts.map((p, i) => (
        <span key={p.text}>
          {i === 0 ? "" : i === parts.length - 1 ? " and " : ", "}
          {p.text} (<span className="font-normal">{p.runs.length === 1 ? "run " : "runs "}{p.runs.map((r, k) => <span key={r}>{k ? ", " : ""}<Link href={`/app/runs/${r}`}>{r}</Link></span>)}</span>)
        </span>
      ))}
      .
    </p>
  );
}
