import Link from "next/link";
import { displaySentence, isTestHarvest } from "@agent/decide";
import type { RunFile } from "@agent/record";
import { solscanTx, usd, utcStamp, units } from "@/lib/format";
import { runKind } from "@agent/runkind";
import { landingSentence, type HarvestState } from "@agent/landed";
import { isOlderNote, OLDER_NOTE_LABEL } from "@agent/note";
import { pctText } from "@agent/pct";
import { walletLabel } from "@agent/wallets";
import { Chip } from "./Chip";
import { WalletHead } from "./WalletHead";
import { ReasonSet } from "./ReasonBlock";
import { TopUpHint } from "./TopUp";

/** One recorded run, in plain words. Every figure comes from the run file. */
export function RunCard({ run, states = {}, harvestOnly = false }: { run: RunFile; states?: Record<string, HarvestState>; harvestOnly?: boolean }) {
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
      <p className="mt-1 text-sm text-muted">{runKind(run.n).label}</p>
      {missed ? <p className="mt-3">The runner did not check in on time. This slot was recorded as missed.</p> : null}
      {!missed && run.owners.length === 0 ? <p className="mt-3 text-muted">No coins were being watched in this slot.</p> : null}
      {!missed ? run.owners.map((o) => {
        const mine = o.coins;
        const mineHarvested = mine.filter((c) => c.code === "HARVESTED");
        if (harvestOnly && harvested.length && !mineHarvested.length) return null;
        return (
          <section key={o.owner} className="wallet-group" aria-label={walletLabel(o.owner).label}>
            <WalletHead owner={o.owner} compact className="mt-2" />
            {mineHarvested.map((c) => (
              <p key={c.mint} className="mt-1 text-lg">
                {isTestHarvest(c) || c.numbers.units == null
                  ? `Test harvest: sold ${c.symbol} and bought it back in one transaction to prove the flow; no loss booked.`
                  : `Sold ${units(Number(c.numbers.units))} ${c.symbol} at a ${usd(c.numbers.lossUsd)} loss and bought it back in the same transaction`}
                {c.quote ? ` · cost ${pctText(Number(c.quote.costPct))}` : ""}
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
            {!harvested.length ? (
              <ul className="mt-1 space-y-1">
                {mine.length === 0 ? <li className="text-muted">No coins were being watched in this slot.</li> : null}
                {mine.map((c) => (
                  <li key={c.mint} className="flex flex-wrap items-center gap-2">
                    <Chip code={c.code} state={c.tx ? states[c.tx.signature] : null} />
                    <span>
                      <strong>{c.symbol}</strong>: {c.code === "PENDING" && c.tx ? landingSentence(states[c.tx.signature], displaySentence(c)) : displaySentence(c)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {mine.some((c) => c.code === "BUDGET_SPENT") ? <TopUpHint className="mt-3" watched={mine.map((c) => c.mint)} /> : null}
            <ReasonSet coins={mine} harvested={mineHarvested} showOthers={!harvestOnly} states={states} />
          </section>
        );
      }) : null}
      {run.note && !(harvestOnly && isOlderNote(run.note)) ? (
        <p className="mt-3 rounded-2xl bg-white p-3 text-sm">
          <strong>Daily note.</strong> {run.note.text}
          {isOlderNote(run.note) ? <span className="mt-1 block text-xs text-muted" data-older-note>{OLDER_NOTE_LABEL}</span> : null}
        </p>
      ) : null}
      <p className="mt-3 text-sm">
        <Link href={`/app/runs/${run.n}`}>See the numbers behind this run</Link>
      </p>
    </article>
  );
}
