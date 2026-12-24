import Link from "next/link";
import { displaySentence, isTestHarvest } from "@agent/decide";
import type { RunFile } from "@agent/record";
import { solscanTx, usd, utcStamp, units } from "@/lib/format";
import { runKind } from "@agent/runkind";
import { landingSentence, type HarvestState } from "@agent/landed";
import { tidyNote } from "@agent/notetext";
import { isOlderNote, OLDER_NOTE_LABEL } from "@agent/note";
import { pctText } from "@agent/pct";
import { walletLabel } from "@agent/wallets";
import { cardPath, harvestCards } from "@agent/card";
import { soldSentence } from "@agent/sold";
import { venueLine } from "@agent/venues";
import { Chip } from "./Chip";
import { WalletHead } from "./WalletHead";
import { ReasonSet, mainCoin } from "./ReasonBlock";
import { ReasonView } from "./ReasonNow";
import { TopUpHint } from "./TopUp";

/** One recorded run, in plain words. Every figure comes from the run file. */
export function RunCard({ run, states = {}, harvestOnly = false, budgetNote = true }: { run: RunFile; states?: Record<string, HarvestState>; harvestOnly?: boolean; budgetNote?: boolean }) {
  const coins = run.owners.flatMap((o) => o.coins);
  const harvested = coins.filter((c) => c.code === "HARVESTED");
  const cards = harvestCards(run, states);
  const missed = run.alerts?.includes("MISSED");
  // The reason is drawn inside the wallet group of the coin it explains.
  const main = mainCoin(coins, harvested);
  return (
    <article className="card-line fade-in">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="num font-semibold">
          Run {run.n} · {utcStamp(run.slot)}
        </p>
        <span className={`chip ${run.mode === "live" ? "chip-grey" : "chip-amber"}`}>{run.mode === "live" ? "Live" : "SIMULATED, NOTHING SENT"}</span>
      </div>
      <p className="mt-1 text-sm text-muted">{runKind(run.n, run.trigger).label}</p>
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
                {soldSentence(c)}
                {c.quote ? ` · cost ${pctText(Number(c.quote.costPct))}` : ""}
                {c.tx ? (
                  <>
                    {" · "}
                    <a href={solscanTx(c.tx.signature)} target="_blank" rel="noreferrer">
                      receipt ↗
                    </a>
                    {cards.filter((k) => k.tx === c.tx!.signature).map((k) => <span key={k.id}>{" · "}<Link href={cardPath(k.id)}>share card</Link></span>)}
                  </>
                ) : null}
              </p>
            ))}
            {mineHarvested.filter((c) => c.quote).map((c) => <p key={c.mint + "v"} className="num text-sm text-muted" data-venues>{c.symbol}: {venueLine(c.quote!)}</p>)}
            {!harvested.length ? (
              <ul className="mt-1 space-y-1">
                {mine.length === 0 ? <li className="text-muted">No coins were being watched in this slot.</li> : null}
                {mine.map((c) => (
                  <li key={c.mint} className="flex flex-wrap items-center gap-2">
                    <Chip code={c.code} state={c.tx ? states[c.tx.signature] : null} />
                    <span>
                      <strong>{c.symbol}</strong>: {c.code === "PENDING" && c.tx ? landingSentence(states[c.tx.signature], displaySentence(c)) : c.code === "BUDGET_SPENT" && !budgetNote ? "Budget used, by design." : displaySentence(c)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {main && mine.includes(main) ? <ReasonSet coins={coins} harvested={harvested} showOthers={!harvestOnly} states={states} renderMain={(c, folded) => <ReasonView run={run.n} coin={c} folded={folded} />} /> : null}
            {budgetNote && mine.some((c) => c.code === "BUDGET_SPENT") ? <TopUpHint className="mt-3" noLine watched={mine.map((c) => c.mint)} /> : null}
          </section>
        );
      }) : null}
      {run.note && !(harvestOnly && isOlderNote(run.note)) ? (
        <p className="mt-3 rounded-2xl bg-white p-3 text-sm">
          <strong>Daily note.</strong> {run.note.source === "template" ? tidyNote(run.note.text) : run.note.text}
          {isOlderNote(run.note) ? <span className="mt-1 block text-xs text-muted" data-older-note>{OLDER_NOTE_LABEL}</span> : null}
        </p>
      ) : null}
      <p className="mt-3 text-sm">
        <Link href={`/app/runs/${run.n}`}>See the numbers behind this run</Link>
      </p>
    </article>
  );
}
