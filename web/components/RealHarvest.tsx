import Link from "next/link";
import type { RunFile } from "@agent/record";
import { isHarvestTx, type HarvestState } from "@agent/landed";
import { isTestHarvest } from "@agent/decide";
import { cardPath, harvestCards } from "@agent/card";
import { soldSentence, valueSold, soldMoney } from "@agent/sold";
import { pctText } from "@agent/pct";
import { unitsShort } from "@agent/units";
import { solscanTx, utcStamp } from "@/lib/format";

/** The landed, loss-booking harvest of a run: the coin the landing page's real panel shows. */
export const realCoin = (run: RunFile, states: Record<string, HarvestState>) =>
  run.owners.flatMap((o) => o.coins).find((c) => isHarvestTx(c) && !isTestHarvest(c) && c.tx && states[c.tx.signature] === "landed");

/** The real harvest of the landing page: one landed transaction on a real holder's wallet, from the run file. Null when the run has none. */
export function RealHarvest({ run, states }: { run: RunFile; states: Record<string, HarvestState> }) {
  const c = realCoin(run, states);
  if (!c?.tx) return null;
  const worth = valueSold(c);
  // The coin kept is what the wallet holds after the round trip; its decimals follow from the amount sold.
  const raw = (v?: string) => (v !== undefined && c.numbers.amountRaw != null && Number(c.numbers.units) > 0 ? Number(v) / (Number(c.numbers.amountRaw) / Number(c.numbers.units)) : null);
  const kept = raw(c.after?.ownerUnits);
  return (
    <div className="field p-6 sm:p-9" data-testid="hero-real">
      <div className="flex items-start justify-between gap-3 text-[13px] font-medium">
        <span className="opacity-85">Run {run.n}, {utcStamp(run.slot)}. On mainnet, signed by a real holder, booked by the agent on its own.</span>
        <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">Real</span>
      </div>
      <div className="mt-4 rounded-3xl bg-white p-5 text-ink shadow-[0_30px_60px_-20px_rgba(4,10,60,.55)] sm:p-6">
        <p className="text-xl font-extrabold tracking-tight">{c.symbol}</p>
        <p className="mt-2 text-[15px]">{soldSentence(c)}.</p>
        <div className="mt-5 grid grid-cols-2 gap-3" data-key-numbers>
          <div className="cell"><small className="block text-[13px] text-muted">Loss booked</small><strong className="nowrap tabular-nums block text-[20px] font-black tracking-tight text-[var(--red)] sm:text-[26px]">{soldMoney(Number(c.numbers.lossUsd ?? 0))}</strong></div>
          <div className="cell"><small className="block text-[13px] text-muted">Below cost</small><strong className="nowrap tabular-nums block text-[20px] font-black tracking-tight sm:text-[26px]">{c.numbers.lossPct != null ? pctText(Number(c.numbers.lossPct)) : "unknown"}</strong></div>
          <div className="cell"><small className="block text-[13px] text-muted">Coin kept</small><strong className="nowrap tabular-nums block text-[20px] font-black tracking-tight sm:text-[26px]">{kept !== null ? `${unitsShort(kept)} ${c.symbol}` : "unknown"}</strong></div>
          <div className="cell"><small className="block text-[13px] text-muted">Value sold</small><strong className="nowrap tabular-nums block text-[20px] font-black tracking-tight sm:text-[26px]">{worth !== null ? soldMoney(worth) : "unknown"}</strong></div>
          <div className="cell"><small className="block text-[13px] text-muted">Sold</small><strong className="nowrap tabular-nums block text-[20px] font-black tracking-tight sm:text-[26px]">{unitsShort(Number(c.numbers.units))}</strong></div>
          <div className="cell"><small className="block text-[13px] text-muted">Round trip cost</small><strong className="nowrap tabular-nums block text-[20px] font-black tracking-tight sm:text-[26px]">{c.quote ? pctText(Number(c.quote.costPct)) : "unknown"}</strong></div>
        </div>
      </div>
      <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-[15px] font-semibold">
        <a className="underline" href={solscanTx(c.tx.signature)} target="_blank" rel="noreferrer">See the transaction on Solscan ↗</a>
        <Link className="underline" href={`/app/runs/${run.n}`}>See run {run.n}</Link>
        {harvestCards(run, states).filter((k) => k.tx === c.tx!.signature).map((k) => <Link key={k.id} className="underline" href={cardPath(k.id)}>Share this harvest</Link>)}
      </p>
    </div>
  );
}
