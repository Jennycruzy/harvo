import Link from "next/link";
import { soldMoney, valueSold } from "@agent/sold";
import { watchedLine } from "@agent/watch";
import { pctText } from "@agent/pct";
import { venueLine } from "@agent/venues";
import { walletLabel } from "@agent/wallets";
import { WalletHead } from "./WalletHead";
import { displaySentence, isTestHarvest } from "@agent/decide";
import type { RunFile, CoinRecord } from "@agent/record";
import { landingSentence, type HarvestState } from "@agent/landed";
import type { Receipt } from "@agent/receipts";
import { Chip } from "./Chip";
import { fieldText } from "@agent/fieldtext";
import { hasReason } from "@agent/reason";
import { ReasonBlock } from "./ReasonBlock";
import { ReasonView } from "./ReasonNow";
import { cardPath, harvestCards } from "@agent/card";
import { runKind, TIMER_NOTE } from "@agent/runkind";
import { TopUpHint } from "./TopUp";
import { PlainCheckText } from "./PlainCheckText";
import { exact, pct2, units, rawUnits, short, solscanTx, usd, utcStamp } from "@/lib/format";

const labelFor = (endpoint: string): string => {
  if (endpoint.includes("/pnl")) return "Wallet profit and loss (average cost)";
  if (endpoint.includes("token_price")) return "Token price";
  if (endpoint.includes("/info")) return "Token info (safety fields)";
  if (endpoint.includes("/pools")) return "Pools (depth and size cap)";
  if (endpoint.includes("simple/price")) return "SOL price";
  return endpoint;
};

const TEST_NOTE = "test harvest, no loss booked";

function Pair({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{k}</dt>
      <dd className="num text-lg font-bold">{v}</dd>
    </div>
  );
}

export function CoinStory({ run, c, decimals, state = null, watched = [], card }: { card?: string; run: number; c: CoinRecord; decimals: number | null; state?: HarvestState | null; watched?: string[] }) {
  const n = c.numbers;
  const isTest = isTestHarvest(c);
  const sold = n.amountRaw != null && decimals !== null ? rawUnits(String(n.amountRaw), decimals) : n.units != null ? Number(n.units) : null;
  const before = c.before && decimals !== null ? rawUnits(c.before.ownerUnits, decimals) : null;
  const after = c.after && decimals !== null ? rawUnits(c.after.ownerUnits, decimals) : null;
  const bought = before !== null && after !== null && sold !== null ? after - (before - sold) : null;
  const harvested = c.code === "HARVESTED";
  const sentence = c.code === "PENDING" ? landingSentence(state, displaySentence(c)) : displaySentence(c);
  return (
    <section className="card-line space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xl font-bold">{c.symbol}</h3>
        <Chip code={c.code} state={state} />
      </div>
      <p>{sentence}</p>
      {card ? <p><Link className="btn btn-quiet" href={cardPath(card)}>Share this harvest</Link></p> : null}
      {c.code === "BUDGET_SPENT" ? <TopUpHint watched={watched} noLine /> : null}
      {c.tx ? (
        <ReasonView run={run} coin={c} folded={state === "did_not_land"} />
      ) : hasReason(c.reason) ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Why, in words</summary>
          <ReasonBlock reason={c.reason} coin={c} />
        </details>
      ) : null}
      {harvested && !isTest ? (
        // A harvest opens with the loss, how far below cost the coin was, and the coin kept; the value sold comes after.
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4" data-key-numbers>
          <Pair k="Loss booked" v={usd(n.lossUsd)} />
          {n.lossPct != null && Number(n.lossPct) >= 0 ? <Pair k="Below cost" v={pctText(Number(n.lossPct))} /> : null}
          {after !== null || bought !== null ? <Pair k="Coin kept" v={`${units((after ?? bought)!)} ${c.symbol}`} /> : null}
          {valueSold(c) !== null ? <Pair k="Value sold" v={soldMoney(valueSold(c)!)} /> : null}
          {sold !== null ? <Pair k="Sold" v={`${units(sold)} ${c.symbol}`} /> : null}
          {bought !== null ? <Pair k="Bought back" v={`${units(bought)} ${c.symbol}`} /> : null}
          {c.quote ? <Pair k="Round trip cost" v={pct2(c.quote.costPct)} /> : null}
        </dl>
      ) : (
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
        {harvested && sold !== null ? <Pair k="Sold" v={`${units(sold)} ${c.symbol}`} /> : n.priceUsd != null ? <Pair k="Price (CoinGecko)" v={usd(n.priceUsd, 4)} /> : null}
        {harvested && valueSold(c) !== null ? <Pair k="Value sold" v={soldMoney(valueSold(c)!)} /> : null}
        {harvested && bought !== null ? <Pair k="Bought back" v={`${units(bought)} ${c.symbol}`} /> : n.avgCostUsd != null ? <Pair k="Average cost" v={usd(n.avgCostUsd, 4)} /> : null}
        {harvested || n.lossUsd != null ? <Pair k="Loss booked" v={usd(isTest || !harvested ? 0 : n.lossUsd)} /> : n.lossPct != null ? (Number(n.lossPct) < 0 ? <Pair k="Up on cost" v={pctText(Math.abs(Number(n.lossPct)))} /> : <Pair k="Down" v={pctText(Number(n.lossPct))} />) : null}
        {c.quote ? <Pair k="Round trip cost" v={pct2(c.quote.costPct)} /> : n.poolReserveUsd != null ? <Pair k="Pool reserve" v={usd(n.poolReserveUsd, 0)} /> : null}
      </dl>
      )}
      {c.quote ? <p className="num text-sm text-muted" data-venues>{venueLine(c.quote)}</p> : null}
      {c.tx ? (
        state === "did_not_land" ? (
          <p>Transaction: <code className="break-all text-sm">{c.tx.signature}</code> (not found on chain)</p>
        ) : (
          <p>Transaction: <a href={solscanTx(c.tx.signature)} target="_blank" rel="noreferrer">{short(c.tx.signature)} on Solscan ↗</a> ({state === "landed" ? "landed" : c.tx.status.toLowerCase()})</p>
        )
      ) : null}
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">All the numbers for this coin</summary>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        {sold !== null && harvested ? <Pair k="Sold" v={`${exact(sold)} ${c.symbol}`} /> : null}
        {harvested && valueSold(c) !== null ? <Pair k="Value sold" v={soldMoney(valueSold(c)!)} /> : null}
        {bought !== null && harvested ? <Pair k="Bought back" v={`${exact(bought)} ${c.symbol}`} /> : null}
        {before !== null ? <Pair k="You hold before" v={`${exact(before)} ${c.symbol}`} /> : null}
        {after !== null ? <Pair k="You hold after" v={`${exact(after)} ${c.symbol}`} /> : null}
        {n.priceUsd != null ? <Pair k="Price (CoinGecko)" v={usd(n.priceUsd, 4)} /> : null}
        {n.avgCostUsd != null ? <Pair k="Average cost" v={<>{usd(n.avgCostUsd, 4)}{n.costSource ? <span className="block text-xs font-normal text-muted">{String(n.costSource)}</span> : null}</>} /> : null}
        {n.lossPct != null ? (Number(n.lossPct) < 0 ? <Pair k="Up on cost" v={pctText(Math.abs(Number(n.lossPct)))} /> : <Pair k="Down" v={pctText(Number(n.lossPct))} />) : null}
        {harvested || n.lossUsd != null ? <Pair k="Loss booked" v={usd(isTest || !harvested ? 0 : n.lossUsd)} /> : null}
        {n.poolReserveUsd != null ? <Pair k="Pool reserve" v={usd(n.poolReserveUsd, 0)} /> : null}
      </dl>
      </details>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">The quote and the swap</summary>
        <div className="mt-3 space-y-3">
      {c.quote ? (
        <div>
          <h4 className="font-bold">The quote</h4>
          <p className="num text-sm text-muted">Swap price {usd(c.quote.impliedPriceUsd, 6)} vs CoinGecko {usd(c.quote.cgPriceUsd, 6)}, gap {pct2(c.quote.gapPct)}. Round trip cost {pct2(c.quote.costPct)}. Sell leg: {c.quote.leg1.venues.join(" + ")}. Buy leg: {c.quote.leg2?.venues.join(" + ") ?? "none"}.{c.quote.sameVenue ? " Both legs used the same venue." : ""}</p>
        </div>
      ) : null}
        </div>
      </details>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Checks on the simulation</summary>
        <div className="mt-3 space-y-3">
      {c.checks ? (
        <div>
          
          <ul className="mt-1 space-y-1 text-sm">
            {c.checks.map((k) => (
              <li key={k.name}><span className={`chip ${k.pass ? "chip-green" : "chip-red"}`}>{k.pass ? "Pass" : "Fail"}</span> <PlainCheckText k={k} decimals={decimals} symbol={c.symbol} /></li>
            ))}
          </ul>
        </div>
      ) : null}
        </div>
      </details>
      {c.sim ? <p className="num text-sm text-muted">Simulation: {c.sim.err ? "error" : "no error"}, {c.sim.bytes} bytes, {c.sim.unitsConsumed.toLocaleString("en-US")} compute units.</p> : null}
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Where the numbers came from</summary>
        <div className="mt-3 space-y-3">
      <div>
        
        <p className="mt-1 text-sm text-muted">Each CoinGecko response is shown with its endpoint, the values used, and a fingerprint (sha256) of the full response. The responses themselves are not republished.</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-muted"><th className="py-1 pr-3 font-semibold">Used for</th><th className="py-1 pr-3 font-semibold">Endpoint</th><th className="py-1 pr-3 font-semibold">Values used</th><th className="py-1 font-semibold">Fingerprint (sha256)</th></tr></thead>
            <tbody>
              {c.cg.map((r) => (
                <tr key={r.endpoint + r.sha256} className="border-t border-line align-top">
                  <td className="py-2 pr-3">{labelFor(r.endpoint)}</td>
                  <td className="py-2 pr-3"><code className="break-all text-xs">{r.endpoint}</code></td>
                  <td className="py-2 pr-3">{Object.entries(r.fields ?? {}).map(([k, v]) => { const f = fieldText(k, v); return <div key={k}><span className="text-muted">{f.label}:</span> {f.text}</div>; })}</td>
                  <td className="py-2"><code className="break-all text-xs text-muted">{r.sha256}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
        </div>
      </details>
    </section>
  );
}

export function RunStory({ run, decimals = {}, recorded = false, states = {}, receipt }: { run: RunFile; decimals?: Record<string, number>; recorded?: boolean; states?: Record<string, HarvestState>; receipt?: Receipt }) {
  const cards = harvestCards(run, states);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`chip ${run.mode === "live" ? "chip-grey" : "chip-amber"}`}>{recorded ? "Recorded" : run.mode === "live" ? "Live" : "SIMULATED, NOTHING SENT"}</span>
        <span className="num">{utcStamp(run.slot)}</span>
      </div>
      {run.alerts?.filter((a) => a !== TEST_NOTE && a !== "manual harvest").length ? <p className="card">{run.alerts.filter((a) => a !== TEST_NOTE && a !== "manual harvest").join(" · ")}</p> : null}
      {run.owners.map((o) => (
        <section key={o.owner} className="wallet-group space-y-6" aria-label={walletLabel(o.owner).label}>
          <WalletHead owner={o.owner} className="" />
          {o.coins.map((c) => <CoinStory key={o.owner + c.mint} run={run.n} c={c} decimals={decimals[c.mint] ?? null} state={c.tx ? states[c.tx.signature] ?? null : null} watched={o.coins.map((x) => x.mint)} card={cards.find((k) => k.tx === c.tx?.signature)?.id} />)}
        </section>
      ))}
      {run.watched ? (
        <section className="card" aria-label="Sample wallets watched" data-testid="watched-section">
          <h3 className="text-lg font-bold">Sample wallets watched (simulated)</h3>
          <p className="mt-1 text-sm text-muted">{watchedLine(run.watched)}. These are dry runs of public wallets with no grant. They are not harvests and are not counted anywhere above.</p>
          <ul className="mt-2 space-y-1 text-sm">
            {run.watched.wallets.map((x) => (
              <li key={x.address}><a href={`/app/dry-run?wallet=${x.address}`}>{x.label}</a>: {x.code === null ? "not read this run" : x.passed ? `${x.symbol} passed every check and would book ${soldMoney(x.wouldBookUsd)}` : `${x.symbol ?? "no coin"} did not pass (${x.code})`}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="card">
        <h3 className="text-lg font-bold">Receipt chain</h3>
        <p className="num mt-1 break-all text-sm">Run {run.n} hash <code>{run.hash}</code></p>
        <p className="num break-all text-sm text-muted">Earlier run hash <code>{run.prevHash}</code></p>
        {(() => {
          const r: Receipt = receipt ?? (run.memoSig ? { kind: "own", sig: run.memoSig } : { kind: "none", sig: null });
          if (r.kind === "none" || !r.sig) return <p className="mt-1 text-sm text-muted">No receipt for this run was found on chain.</p>;
          return (
            <p className="mt-1 text-sm">
              {r.kind === "repair" ? `Receipt posted again by run ${r.by}: ` : "On-chain memo: "}
              <a href={solscanTx(r.sig)} target="_blank" rel="noreferrer">{short(r.sig)} on Solscan ↗</a>
              {r.kind === "repair" ? " (the memo this run first sent never landed)" : ""}
            </p>
          );
        })()}
        <p className="mt-2 text-sm text-muted">{run.version === "manual" ? `${runKind(run.n, run.trigger).label}. ${TIMER_NOTE}` : `Agent version ${run.version}. Run took ${(run.durationMs / 1000).toFixed(1)} s.`}</p>
      </section>
    </div>
  );
}
