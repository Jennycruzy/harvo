"use client";
import Link from "next/link";
import { useState } from "react";
import { exact, pct2, rawUnits, usd } from "@/lib/format";
import type { DryRunResult } from "@/lib/server/dryrun";

/** One click on the landing page: simulate a harvest on a public sample wallet and show the result in place. */
export function TryCard({ wallet }: { wallet: string }) {
  const [res, setRes] = useState<DryRunResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/dry-run?wallet=${wallet}`);
      const j = await r.json();
      if (!r.ok) setErr(j.error ?? "Could not simulate right now."); else setRes(j);
    } catch { setErr("Could not reach the server."); }
    setBusy(false);
  }

  const h = res?.harvest;
  const dec = res?.picked?.decimals ?? 0;
  const before = h?.before ? rawUnits(h.before.ownerUnits, dec) : null;
  const after = h?.after ? rawUnits(h.after.ownerUnits, dec) : null;
  const passed = h?.checks?.filter((c) => c.pass).length ?? 0;
  const total = h?.checks?.length ?? 0;

  return (
    <section aria-labelledby="try" className="card sm:p-10">
      <h2 id="try" className="text-3xl font-black tracking-[-0.03em]">Try it now, with no wallet and no money</h2>
      <p className="mt-1 text-muted">One click simulates a real harvest on mainnet for a public sample wallet. SIMULATED, NOTHING SENT.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="btn" onClick={go} disabled={busy}>{busy ? "Simulating…" : "Simulate a harvest"}</button>
        <Link href="/app/dry-run" className="text-sm">Use your own address</Link>
      </div>
      {busy ? <p className="mt-3 text-muted" role="status">Reading the wallet from CoinGecko and simulating on mainnet. This takes up to 20 seconds.</p> : null}
      {err ? <p className="mt-3 font-semibold text-[var(--red)]" role="alert">{err}</p> : null}
      {res ? (
        <div className="mt-6 rounded-2xl bg-[var(--tint)] p-5" aria-live="polite">
          <p className="banner banner-sim">SIMULATED, NOTHING SENT</p>
          {res.picked && h?.quote ? (
            <>
              {res.canHarvest ? (
                <p className="mt-3">It picked <strong>{res.picked.symbol}</strong>, the biggest loss in this wallet whose simulation passes every check.</p>
              ) : (
                <p className="mt-3"><strong>None of these coins can be harvested right now.</strong> {res.tried.map((t) => `${t.symbol}: ${t.sentence}`).join(" ")}</p>
              )}
              <dl className="num mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div><dt className="text-sm text-muted">Loss it would book</dt><dd className="text-3xl font-black tracking-tight">{usd(res.outcome?.numbers.lossUsd)}</dd></div>
                <div><dt className="text-sm text-muted">You hold before</dt><dd className="text-3xl font-black tracking-tight">{before === null ? "not simulated" : exact(before)}</dd></div>
                <div><dt className="text-sm text-muted">You hold after</dt><dd className="text-3xl font-black tracking-tight">{after === null ? "not simulated" : exact(after)}</dd></div>
                <div><dt className="text-sm text-muted">Round trip cost</dt><dd className="text-3xl font-black tracking-tight">{pct2(h.quote.costPct)}</dd></div>
              </dl>
              <p className="mt-3"><span className={`chip ${passed === total ? "chip-green" : "chip-red"}`}>{passed} of {total} checks passed</span></p>
            </>
          ) : (
            <p className="mt-3">{res.outcome?.sentence ?? "No coin in this wallet is both below its average cost and eligible right now."}</p>
          )}
          <p className="mt-3 text-sm"><Link href={`/app/dry-run?wallet=${res.wallet}`}>See every check and the coins in this wallet</Link> · Data by CoinGecko</p>
        </div>
      ) : null}
    </section>
  );
}
