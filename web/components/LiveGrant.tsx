import { grantView, type BudgetState } from "@agent/grantview";
import { TopUpButton } from "./TopUp";
import type { OwnerFile } from "@agent/owners";
import { walletLabel } from "@agent/wallets";
import { BUDGET_WHY, TOPUP_LINE } from "@agent/topup";
import { worstCaseText } from "@agent/signpreview";
import { short, solscanAcct, solscanTx, units } from "@/lib/format";

/** The live owner's current grant, read from the public record. Read only. */
export function LiveGrant({ file, chain = {}, prices = {} }: { file: OwnerFile | null; chain?: Record<string, BudgetState | null>; prices?: Record<string, number> }) {
  if (!file) return null;
  const g = grantView(file, chain);
  const watched = g.rows.map((r) => r.mint);
  const who = walletLabel(g.owner);
  return (
    <section className="card" aria-labelledby="live-grant">
      <h2 id="live-grant" className="text-xl font-bold">Live grant: {who.label}</h2>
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
            <strong>{r.symbol}</strong>{" "}
            {r.budget?.kind === "active" ? <span className="num text-muted">budget left {units(r.budget.leftUnits)} {r.symbol} (signed for {units(r.budgetUnits)})</span> : null}
            {r.budget?.kind === "used_up" ? <span className="font-semibold" data-budget-used-up>Budget used, by design</span> : null}
            {r.budget?.kind === "replaced" ? <span className="font-semibold">Another app now holds the permission on this coin</span> : null}
            {!r.budget ? <span className="num text-muted">signed for {units(r.budgetUnits)} {r.symbol}; what is left could not be read just now</span> : null}
            {r.budget?.kind === "used_up" ? <span className="block"><span className="text-sm">{TOPUP_LINE} {BUDGET_WHY}</span><br /><TopUpButton watched={watched} /></span> : null}
            {r.budget?.kind === "used_up" || r.budget?.kind === "replaced" ? null : <span className="block text-sm text-muted" data-testid="worst-case">{worstCaseText(r.symbol, r.budget?.kind === "active" ? r.budget.leftUnits : r.budgetUnits, prices[r.mint])}</span>}
            <span className="block text-sm">{r.packLabel}{r.twinMint ? <> · similar coin <a href={solscanAcct(r.twinMint)} target="_blank" rel="noreferrer">{short(r.twinMint)}</a></> : null}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">Signed by the owner in <a href={solscanTx(who.grantSig ?? g.grantSig)} target="_blank" rel="noreferrer">this transaction</a>. Settings hash <span className="num">{short(g.hash)}</span>.</p>
    </section>
  );
}
