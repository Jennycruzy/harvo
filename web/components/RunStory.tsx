import type { RunFile, CoinRecord } from "@agent/record";
import { Chip } from "./Chip";
import { solscanTx, usd, units, utcStamp, short } from "@/lib/format";

const labelFor = (endpoint: string): string => {
  if (endpoint.includes("/pnl")) return "Wallet profit and loss (average cost)";
  if (endpoint.includes("token_price")) return "Token price";
  if (endpoint.includes("/info")) return "Token info (safety fields)";
  if (endpoint.includes("/pools")) return "Pools (depth and size cap)";
  if (endpoint.includes("simple/price")) return "SOL price";
  return endpoint;
};

export function CoinStory({ c }: { c: CoinRecord }) {
  const n = c.numbers;
  return (
    <section className="card-line space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xl font-bold">{c.symbol}</h3>
        <Chip code={c.code} />
        <span className="text-muted">{c.sentence}</span>
      </div>
      <dl className="num grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
        {n.priceUsd != null ? <><dt className="text-muted">Price (CoinGecko)</dt><dd>{usd(n.priceUsd, 6)}</dd></> : null}
        {n.avgCostUsd != null ? <><dt className="text-muted">Average cost (CoinGecko)</dt><dd>{usd(n.avgCostUsd, 6)}</dd></> : null}
        {n.lossPct != null ? <><dt className="text-muted">Down</dt><dd>{n.lossPct}%</dd></> : null}
        {n.units != null ? <><dt className="text-muted">Units sold</dt><dd>{units(Number(n.units))}</dd></> : null}
        {n.lossUsd != null ? <><dt className="text-muted">Loss</dt><dd>{usd(n.lossUsd)}</dd></> : null}
        {n.poolReserveUsd != null ? <><dt className="text-muted">Pool reserve</dt><dd>{usd(n.poolReserveUsd, 0)}</dd></> : null}
      </dl>
      {c.quote ? (
        <div>
          <h4 className="font-bold">The quote</h4>
          <p className="num text-sm text-muted">Swap price {usd(c.quote.impliedPriceUsd, 6)} vs CoinGecko {usd(c.quote.cgPriceUsd, 6)}, gap {c.quote.gapPct}%. Round trip cost {c.quote.costPct}%. Sell leg: {c.quote.leg1.venues.join(" + ")}. Buy leg: {c.quote.leg2?.venues.join(" + ") ?? "none"}.{c.quote.sameVenue ? " Both legs used the same venue." : ""}</p>
        </div>
      ) : null}
      {c.checks ? (
        <div>
          <h4 className="font-bold">Checks on the simulation</h4>
          <ul className="mt-1 space-y-1 text-sm">
            {c.checks.map((k) => (
              <li key={k.name}><span className={`chip ${k.pass ? "chip-green" : "chip-red"}`}>{k.pass ? "Pass" : "Fail"}</span> <strong>{k.name.replaceAll("_", " ")}</strong> <span className="text-muted">{k.detail}</span></li>
            ))}
          </ul>
        </div>
      ) : null}
      {c.sim ? <p className="num text-sm text-muted">Simulation: {c.sim.err ? "error" : "no error"}, {c.sim.bytes} bytes, {c.sim.unitsConsumed.toLocaleString("en-US")} compute units.</p> : null}
      {c.tx ? <p>Transaction: <a href={solscanTx(c.tx.signature)} target="_blank" rel="noreferrer">{short(c.tx.signature)} on Solscan ↗</a> ({c.tx.status.toLowerCase()})</p> : null}
      {c.before && c.after ? <p className="num text-sm text-muted">Owner units before {c.before.ownerUnits}, after {c.after.ownerUnits} (raw units).</p> : null}
      <div>
        <h4 className="font-bold">CoinGecko responses behind these numbers</h4>
        <ul className="mt-1 space-y-1 text-sm">
          {c.cg.map((r) => (
            <li key={r.endpoint + r.sha256}>{labelFor(r.endpoint)} <code className="break-all text-xs text-muted">sha256 {r.sha256}</code></li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function RunStory({ run }: { run: RunFile }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`chip ${run.mode === "live" ? "chip-grey" : "chip-amber"}`}>{run.mode === "live" ? "Live" : "SIMULATED, NOTHING SENT"}</span>
        <span className="num">{utcStamp(run.slot)}</span>
      </div>
      {run.alerts?.length ? <p className="card">{run.alerts.join(" · ")}</p> : null}
      {run.owners.flatMap((o) => o.coins.map((c) => <CoinStory key={o.owner + c.mint} c={c} />))}
      <section className="card">
        <h3 className="text-lg font-bold">Receipt chain</h3>
        <p className="num mt-1 break-all text-sm">Run {run.n} hash <code>{run.hash}</code></p>
        <p className="num break-all text-sm text-muted">Earlier run hash <code>{run.prevHash}</code></p>
        {run.memoSig ? <p className="mt-1 text-sm">On-chain memo: <a href={solscanTx(run.memoSig)} target="_blank" rel="noreferrer">{short(run.memoSig)} on Solscan ↗</a></p> : <p className="mt-1 text-sm text-muted">No on-chain memo was sent for this run.</p>}
        <p className="mt-2 text-sm text-muted">Agent version {run.version}. Run took {run.durationMs} ms.</p>
      </section>
    </div>
  );
}
