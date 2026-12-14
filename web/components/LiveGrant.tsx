import { grantView } from "@agent/grantview";
import type { OwnerFile } from "@agent/owners";
import { short, solscanAcct, solscanTx, units } from "@/lib/format";

/** The demo owner's current grant, read from the public record. Read only. */
export function LiveGrant({ file }: { file: OwnerFile | null }) {
  if (!file) return null;
  const g = grantView(file);
  return (
    <section className="card" aria-labelledby="live-grant">
      <h2 id="live-grant" className="text-xl font-bold">Live grant on the demo wallet</h2>
      <p className="mt-1 text-muted">This is what the agent is allowed to do right now for <a href={solscanAcct(g.owner)} target="_blank" rel="noreferrer">{short(g.owner)}</a>. It is read from the public record, and nothing here can be changed from this page.</p>
      <dl className="num mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <div><dt className="text-sm text-muted">Acts when a coin is down</dt><dd className="text-xl font-extrabold">{g.thresholdPct}% or more</dd></div>
        <div><dt className="text-sm text-muted">Minimum loss to book</dt><dd className="text-xl font-extrabold">${g.minLossUsd}</dd></div>
        <div><dt className="text-sm text-muted">Highest round trip cost</dt><dd className="text-xl font-extrabold">{g.maxCostPct}%</dd></div>
        <div><dt className="text-sm text-muted">Tax country</dt><dd className="text-xl font-extrabold">{g.country}</dd></div>
      </dl>
      <ul className="mt-4 space-y-2">
        {g.rows.map((r) => (
          <li key={r.mint} className="card-line">
            <strong>{r.symbol}</strong> <span className="num text-muted">budget {units(r.budgetUnits)} {r.symbol}</span>
            <span className="block text-sm">{r.packLabel}{r.twinMint ? <> · similar coin <a href={solscanAcct(r.twinMint)} target="_blank" rel="noreferrer">{short(r.twinMint)}</a></> : null}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">Signed by the owner in <a href={solscanTx(g.grantSig)} target="_blank" rel="noreferrer">this transaction</a>. Settings hash <span className="num">{short(g.hash)}</span>.</p>
    </section>
  );
}
