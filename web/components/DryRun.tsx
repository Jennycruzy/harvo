"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Attribution } from "./Attribution";
import { CoinCard } from "./Portfolio";
import { Chip } from "./Chip";
import { ReasonBlock } from "./ReasonBlock";
import { PlainCheckText } from "./PlainCheckText";
import { DryRunSteps } from "./DryRunSteps";
import { CostLine } from "./CostLine";
import { CostResetNotes } from "./CostResetNotes";
import { pct2, units, usd, utcStamp } from "@/lib/format";
import type { DryRunResult } from "@/lib/server/dryrun";

type Samples = Array<{ label: string; address: string; bookedUsd?: number }>;

function Inner({ samples, saved, real }: { samples: Samples; saved: Record<string, DryRunResult>; real?: ReactNode }) {
  const params = useSearchParams();
  const [addr, setAddr] = useState(params.get("wallet") ?? "");
  const [res, setRes] = useState<DryRunResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<string[]>([]);
  const [fromSaved, setFromSaved] = useState<string | null>(null);

  /** A sample wallet shows the result saved by the sample script at once; `live` runs it again now. */
  async function run(a: string, live = false) {
    const wallet = a.trim();
    setErr(null);
    setRes(null);
    setSteps([]);
    setFromSaved(null);
    const hit = live ? undefined : saved[wallet];
    if (hit) {
      setRes(hit);
      setFromSaved(hit.at);
      return;
    }
    setBusy(true);
    setSteps(["Starting a read-only simulation. Nothing will be sent."]);
    try {
      const r = await fetch(`/api/dry-run/stream?wallet=${encodeURIComponent(wallet)}`);
      if (!r.ok || !r.body) {
        const j = await r.json().catch(() => ({}));
        setErr(j.error ?? "Could not simulate.");
        return;
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (value) buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = done ? "" : lines.pop() ?? "";
        for (const line of done ? lines.filter(Boolean) : lines) {
          const m = JSON.parse(line) as { step?: string; result?: DryRunResult; error?: string };
          if (m.step) setSteps((x) => (x.includes(m.step!) ? x : [...x, m.step!]));
          if (m.result) setRes(m.result);
          if (m.error) setErr(m.error);
        }
        if (done) break;
      }
    } catch {
      setErr("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const w = params.get("wallet");
    if (w) void run(w);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const h = res?.harvest;
  const dec = res?.picked?.decimals ?? 0;
  const before = h?.before ? Number(h.before.ownerUnits) / 10 ** dec : null;
  const after = h?.after ? Number(h.after.ownerUnits) / 10 ** dec : null;

  return (
    <div>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run(addr); }}>
        <label className="sr-only" htmlFor="dr">Wallet address</label>
        <input id="dr" type="text" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Paste any Solana wallet address" className="min-w-[240px] flex-1" />
        <button className="btn" type="submit" disabled={busy || !addr.trim()}>{busy ? "Simulating…" : "Simulate a harvest"}</button>
      </form>
      {samples.length ? (
        <p className="mt-3 text-sm text-muted">
          Public wallets with fallen coins (shows the saved result at once; run live takes about 15 s):{" "}
          {samples.map((s) => (
            <button key={s.address} className="mr-3 underline" onClick={() => { setAddr(s.address); void run(s.address); }}>{s.label}</button>
          ))}
        </p>
      ) : null}
      {!res && !steps.length && !err && !busy ? (
        <div className="mt-8 grid gap-6 lg:grid-cols-2" data-testid="dry-empty">
          <div>
            <h2 className="mb-3 text-xl font-black tracking-tight">A real harvest, for comparison</h2>
            {real}
          </div>
          <div className="card">
            <h2 className="text-xl font-black tracking-tight">Or simulate one on a public wallet</h2>
            <p className="mt-1 text-muted">Show the saved result at once, or run it live (about 15 s). Simulated, nothing sent.</p>
            <ul className="mt-4 space-y-3">
              {samples.map((s) => (
                <li key={s.address} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4">
                  <span>
                    <strong className="block">{s.label}</strong>
                    {s.bookedUsd != null ? <span className="text-sm text-muted">the same checks would book {usd(s.bookedUsd)} (simulated)</span> : null}
                  </span>
                  <button className="btn" type="button" onClick={() => { setAddr(s.address); void run(s.address); }}>Show saved result, or run live (~15 s)</button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      {steps.length && !res ? (
        <ol className="mt-6 space-y-1 text-sm" aria-label="What the simulation is doing" aria-live="polite" data-testid="dry-steps">
          {steps.map((t, i) => (
            <li key={t} className={i === steps.length - 1 && busy ? "font-semibold" : "text-muted"}>{i === steps.length - 1 && busy ? "… " : "✓ "}{t}</li>
          ))}
        </ol>
      ) : null}
      {err ? <p className="mt-6 font-semibold text-[var(--red)]" role="alert">{err}</p> : null}
      {res ? (
        <section className="mt-8 space-y-6" aria-live="polite">
          <p className="banner banner-sim">SIMULATED, NOTHING SENT. This is a mainnet simulation. No key was used and no money moved.</p>
          {fromSaved ? (
            <p className="text-sm text-muted" data-testid="saved-result">
              Saved result, simulated {utcStamp(fromSaved)} by the sample script, shown at once.{" "}
              <button className="btn btn-quiet" type="button" onClick={() => void run(res.wallet, true)}>Run it live again (~15 s)</button>
            </p>
          ) : null}
          {!res.picked ? (
            <p className="card">No coin in this wallet is both below its average cost and eligible for the agent. {res.portfolio.rows.length ? "Each coin below says why." : "Either nothing is below cost or CoinGecko has no cost for it."}</p>
          ) : (
            <>
              {res.canHarvest ? (
                <>
                  <h2 className="text-2xl font-bold">It picked {res.picked.symbol}</h2>
                  <p className="text-muted">{res.picked.symbol} is the biggest loss in this wallet whose simulation passes every check.{res.tried.length > 1 ? ` It tried ${res.tried.length} coins, biggest loss first.` : ""}</p>
                </>
              ) : (
                <>
                  <h2 className="text-2xl font-bold">None of these coins can be harvested right now</h2>
                  <ul className="space-y-1">
                    {res.tried.map((t) => <li key={t.mint}><strong>{t.symbol}</strong>: {t.sentence}</li>)}
                  </ul>
                  <p className="text-muted">The biggest loss, {res.picked.symbol}, is shown below with the check that stopped it.</p>
                </>
              )}
              <ReasonBlock reason={res.reason} />
              {res.outcome ? (
                <p className="flex flex-wrap items-center gap-2"><Chip code={res.outcome.code} /> <span>{res.outcome.sentence}</span></p>
              ) : null}
              {res.cost ? <CostLine cost={res.cost} className="card" /> : null}
              {h?.quote ? (
                <div className="card">
                  <dl className="num grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                    <div><dt className="text-sm text-muted">Loss it would book</dt><dd className="text-2xl font-extrabold">{usd(res.outcome?.numbers.lossUsd)}</dd></div>
                    <div><dt className="text-sm text-muted">Round trip cost</dt><dd className="text-2xl font-extrabold">{pct2(h.quote.costPct)}</dd></div>
                    <div><dt className="text-sm text-muted">You hold before</dt><dd className="text-2xl font-extrabold">{before === null ? "not simulated" : units(before)}</dd></div>
                    <div><dt className="text-sm text-muted">You hold after</dt><dd className="text-2xl font-extrabold">{after === null ? "not simulated" : units(after)}</dd></div>
                  </dl>
                  <p className="mt-3 text-sm text-muted">Swap price vs CoinGecko price gap: {pct2(h.quote.gapPct)}. Route: {h.quote.leg1.venues.join(" + ")} then {h.quote.leg2?.venues.join(" + ") ?? "n/a"}. {h.sim ? `${h.sim.bytes} bytes, ${h.sim.unitsConsumed.toLocaleString("en-US")} compute units.` : ""}</p>
                </div>
              ) : null}
              {res.steps ? <DryRunSteps steps={res.steps} symbol={res.picked.symbol} /> : null}
              {h?.checks ? (
                <div>
                  <h3 className="text-xl font-bold">Checks on the simulation</h3>
                  <ul className="mt-2 space-y-1">
                    {h.checks.map((c) => (
                      <li key={c.name} className="flex items-baseline gap-2">
                        <span className={`chip shrink-0 ${c.pass ? "chip-green" : "chip-red"}`}>{c.pass ? "Pass" : "Fail"}</span>
                        <span className="min-w-0 flex-1"><PlainCheckText k={c} decimals={dec} symbol={res.picked?.symbol ?? ""} /></span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
          <div>
            <h3 className="text-xl font-bold">Coins below cost in this wallet</h3>
            <CostResetNotes notes={res.portfolio.costResets} />
            <div className="mt-3 grid gap-4 sm:grid-cols-2">{res.portfolio.rows.map((r) => <CoinCard key={r.mint} r={r} />)}</div>
          </div>
          <Attribution />
        </section>
      ) : null}
    </div>
  );
}

export function DryRunView({ samples, saved = {}, real }: { samples: Samples; saved?: Record<string, DryRunResult>; real?: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Inner samples={samples} saved={saved} real={real} />
    </Suspense>
  );
}
