import Link from "next/link";
import type { RunFile } from "@agent/record";
import { solscanTx, usd, utcStamp, units } from "@/lib/format";
import { Chip } from "./Chip";

/** One recorded run, in plain words. Every figure comes from the run file. */
export function RunCard({ run }: { run: RunFile }) {
  const coins = run.owners.flatMap((o) => o.coins);
  const harvested = coins.filter((c) => c.code === "HARVESTED");
  const missed = run.alerts?.includes("MISSED");
  return (
    <article className="card-line fade-in">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="num font-semibold">
          Run {run.n} · {utcStamp(run.slot)}
        </p>
        <span className={`chip ${run.mode === "live" ? "chip-grey" : "chip-amber"}`}>{run.mode === "live" ? "Live" : "SIMULATED, NOTHING SENT"}</span>
      </div>
      {missed ? <p className="mt-3">The runner did not check in on time. This slot was recorded as missed.</p> : null}
      {harvested.map((c) => (
        <p key={c.mint} className="mt-3 text-lg">
          Sold {units(Number(c.numbers.units ?? 0))} {c.symbol} at a {usd(c.numbers.lossUsd)} loss and bought it back in the same transaction
          {c.quote ? ` · cost ${Number(c.quote.costPct).toFixed(2)}%` : ""}
          {c.tx ? (
            <>
              {" · "}
              <a href={solscanTx(c.tx.signature)} target="_blank" rel="noreferrer">
                receipt ↗
              </a>
            </>
          ) : null}
        </p>
      ))}
      {!harvested.length && !missed ? (
        <ul className="mt-3 space-y-1">
          {coins.length === 0 ? <li className="text-muted">No coins were being watched in this slot.</li> : null}
          {coins.map((c) => (
            <li key={c.mint} className="flex flex-wrap items-center gap-2">
              <Chip code={c.code} />
              <span>
                <strong>{c.symbol}</strong>: {c.sentence}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-sm">
        <Link href={`/app/runs/${run.n}`}>See the numbers behind this run</Link>
      </p>
    </article>
  );
}
