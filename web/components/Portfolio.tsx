"use client";
import { pctText } from "@agent/pct";
import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Attribution } from "./Attribution";
import { WalletButton } from "./WalletButton";
import { units, usd } from "@/lib/format";
import { CostResetNotes } from "./CostResetNotes";
import { TopUpHint, useBudget } from "./TopUp";
import { resetText } from "@agent/costreset";
import { belowCostSentence } from "@agent/belowcost";
import type { Portfolio as P } from "@/lib/server/portfolio";

export function usePortfolio(address: string | null) {
  const [data, setData] = useState<P | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!address) return;
    let live = true;
    setLoading(true);
    setError(null);
    fetch(`/api/portfolio?wallet=${encodeURIComponent(address)}`)
      .then(async (r) => {
        const j = await r.json();
        if (!live) return;
        if (!r.ok) setError(j.error ?? "Could not read that wallet.");
        else setData(j);
      })
      .catch(() => live && setError("Could not reach the server."))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [address]);
  return { data, error, loading };
}

export function CoinCard({ r, budgetSpent = false, watched = [] }: { r: P["rows"][number]; budgetSpent?: boolean; watched?: string[] }) {
  return (
    <article className="card-line lift fade-in">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-extrabold tracking-tight">{r.symbol}</h3>
          <p className="text-sm text-muted">{r.name}</p>
        </div>
        <span className={`chip ${r.eligible ? "chip-green" : "chip-grey"}`} title="CoinGecko's token check: no way for the issuer to freeze accounts, a trust score of 40 or more, and a deep enough pool. The issuer may keep the right to mint more only when CoinGecko lists the coin, its trust score is 70 or more and its pool holds $1M or more.">{r.eligible ? "Passes the token check" : "Fails the token check"}</span>
      </div>
      <p className="num nowrap mt-4 text-[34px] font-black leading-none tracking-tight text-[var(--red)]">-{usd(r.lossUsd)}</p>
      <p className="num mt-1 text-muted">{pctText(r.lossPct)} below your average cost</p>
      <div className="num mt-4 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-sm" aria-hidden="true">
        <span>You paid</span><span className="bar"><i /></span><b>{usd(Number(r.valueUsd) + Number(r.lossUsd))}</b>
        <span>Worth now</span><span className="bar now"><i style={{ width: `${Math.max(1.5, (100 * Number(r.valueUsd)) / Math.max(1e-9, Number(r.valueUsd) + Number(r.lossUsd)))}%` }} /></span><b>{usd(r.valueUsd)}</b>
      </div>
      <dl className="num mt-4 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">You hold</dt><dd className="text-right">{units(r.units)} {r.symbol}</dd>
        <dt className="text-muted">Value now</dt><dd className="text-right">{usd(r.valueUsd)}</dd>
        <dt className="text-muted">Average cost</dt><dd className="text-right">{usd(r.avgCostUsd, 4)} <span className="text-muted">({r.costReset ? resetText(r.costReset) : "CoinGecko wallet PnL"})</span></dd>
        <dt className="text-muted">Price now</dt><dd className="text-right">{usd(r.priceUsd, 4)}</dd>
      </dl>
      {budgetSpent ? <TopUpHint className="mt-3" watched={watched} /> : null}
      {r.reason ? <p className="mt-3 text-sm text-muted">{r.reason}</p> : null}
      {r.note ? <p className="mt-3 text-sm text-muted">{r.note}</p> : null}
    </article>
  );
}

export function PortfolioView() {
  const { publicKey } = useWallet();
  const [typed, setTyped] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const address = publicKey?.toBase58() ?? submitted;
  const { data, error, loading } = usePortfolio(address);
  const budget = useBudget(address);

  return (
    <div>
      <div className="flex flex-wrap items-start gap-6">
        <WalletButton />
        <form
          className="flex min-w-[260px] flex-1 flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setSubmitted(typed.trim());
          }}
        >
          <label className="sr-only" htmlFor="addr">Wallet address</label>
          <input id="addr" type="text" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or paste any address to look (read only)" className="min-w-[200px] flex-1" />
          <button className="btn btn-quiet" type="submit" disabled={loading}>{loading ? "Looking…" : "Look"}</button>
        </form>
      </div>
      {loading ? <p className="mt-6 text-muted" role="status">Reading the wallet from CoinGecko and checking each coin below cost. This can take up to 15 seconds.</p> : null}
      {error ? <p className="mt-6 font-semibold text-[var(--red)]" role="alert">{error}</p> : null}
      {data ? (
        <section className="mt-8" aria-live="polite">
          <p className="num text-lg">
            {belowCostSentence(data, (n) => usd(n, Number.isInteger(n) ? 0 : 2))}
          </p>
          <CostResetNotes notes={data.costResets} />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {data.rows.map((r) => <CoinCard key={r.mint} r={r} budgetSpent={Boolean(budget?.spent.some((s) => s.mint === r.mint))} watched={budget?.watched ?? []} />)}
          </div>
          {data.rows.length ? (
            <div className="mt-6 flex flex-wrap gap-3">
              <Link className="btn" href={`/app/setup?wallet=${data.wallet}`}>Set up the agent</Link>
              <Link className="btn btn-quiet" href={`/app/dry-run?wallet=${data.wallet}`}>Simulate a harvest</Link>
            </div>
          ) : null}
          <div className="mt-6"><Attribution /></div>
        </section>
      ) : null}
    </div>
  );
}
