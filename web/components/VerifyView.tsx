"use client";
import { runKind } from "@agent/runkind";
import { useState } from "react";
import { canonical, GENESIS_HASH } from "@agent/canonical";
import type { RunFile, RunIndex } from "@agent/record";
import { checkHarvests, isHarvestTx, type ChainSeen } from "@agent/landed";

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function VerifyView() {
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | boolean>(null);

  async function run() {
    setBusy(true);
    setDone(null);
    const out: string[] = [];
    const say = (s: string) => { out.push(s); setLog([...out]); };
    let ok = true;
    try {
      const idx = (await (await fetch("/api/runs")).json()) as RunIndex;
      say(`Found ${idx.runs.length} published runs.`);
      const runs: RunFile[] = [];
      for (const e of idx.runs) runs.push((await (await fetch(`/api/runs?n=${e.n}`)).json()) as RunFile);
      const repairs = new Map<number, { hash: string; sig: string; by: number }>();
      for (const f of runs) for (const r of f.memoRepairs ?? []) repairs.set(r.n, { hash: r.hash, sig: r.sig, by: f.n });
      const carries = async (sig: string, n: number, hash: string) =>
        Boolean((await (await fetch(`/api/receipt?sig=${sig}&n=${n}&hash=${hash}`)).json()).matches);
      let prev = GENESIS_HASH;
      for (const f of runs) {
        const { hash, memoSig, memoError: _memoError, ...body } = f;
        const h = await sha256Hex(f.prevHash + canonical(body));
        if (f.prevHash !== prev) { ok = false; say(`Run ${f.n}: does not link to the run before it.`); }
        if (h !== hash) { ok = false; say(`Run ${f.n}: hash does not match its contents.`); }
        prev = hash;
        if (memoSig && (await carries(memoSig, f.n, hash))) { say(`Run ${f.n} (${runKind(f.n).label}): hash links and the on-chain receipt carries it.`); continue; }
        const fix = repairs.get(f.n);
        if (fix && fix.hash === hash && (await carries(fix.sig, f.n, hash))) {
          say(`Run ${f.n} (${runKind(f.n).label}): hash links. Its own receipt did not land the first time, so run ${fix.by} posted it again. The repair is on chain.`);
          continue;
        }
        ok = false;
        say(`Run ${f.n}: no receipt on chain carries this run's hash.`);
      }
      const sigs = [...new Set(runs.flatMap((f) => f.owners.flatMap((o) => o.coins.filter(isHarvestTx).map((c) => c.tx!.signature))))];
      const seen: Record<string, ChainSeen> = {};
      for (let i = 0; i < sigs.length; i += 50) {
        const r = await fetch(`/api/landing?sigs=${sigs.slice(i, i + 50).join(",")}`);
        if (r.ok) Object.assign(seen, await r.json());
      }
      say(sigs.length ? `Checking ${sigs.length} harvest transaction${sigs.length === 1 ? "" : "s"} on chain.` : "No harvest transactions in the record yet.");
      for (const h of checkHarvests(runs, seen)) {
        if (!h.ok) ok = false;
        say(h.line);
      }
      say(ok ? "Everything checks out." : "Some checks failed. See above.");
    } catch {
      ok = false;
      say("Could not finish. Check your connection and try again.");
    }
    setDone(ok);
    setBusy(false);
  }

  return (
    <div>
      <button className="btn" onClick={run} disabled={busy}>{busy ? "Checking…" : "Check every run"}</button>
      <p className="mt-2 text-sm text-muted">This runs in your browser against the public data, reading each receipt from the Solana network. You can also run <code>npm run verify</code> from the repository.</p>
      <ul className="mt-6 space-y-1 num" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
      {done !== null ? <p className={`mt-4 chip ${done ? "chip-green" : "chip-red"}`}>{done ? "Verified" : "Problems found"}</p> : null}
    </div>
  );
}
