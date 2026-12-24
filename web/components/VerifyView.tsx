"use client";
import { runKind } from "@agent/runkind";
import { useState } from "react";
import { canonical, GENESIS_HASH } from "@agent/canonical";
import type { RunFile, RunIndex } from "@agent/record";
import { chunks, mapLimit } from "@agent/pool";
import { checkHarvests, isHarvestTx, type ChainSeen } from "@agent/landed";

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function VerifyView() {
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [done, setDone] = useState<null | boolean>(null);

  async function run() {
    setBusy(true);
    setDone(null);
    setProgress(null);
    const out: string[] = [];
    const say = (s: string) => { out.push(s); setLog([...out]); };
    let ok = true;
    try {
      const idx = (await (await fetch("/api/runs")).json()) as RunIndex;
      say(`Found ${idx.runs.length} published runs.`);
      // Run files are read eight at a time, receipts twenty to a request, three requests at once.
      let read = 0;
      const runs = await mapLimit(idx.runs, 8, async (e) => {
        const f = (await (await fetch(`/api/runs?n=${e.n}`)).json()) as RunFile;
        setProgress(`Read ${++read} of ${idx.runs.length} runs`);
        return f;
      });
      const repairs = new Map<number, { hash: string; sig: string; by: number }>();
      for (const f of runs) for (const r of f.memoRepairs ?? []) repairs.set(r.n, { hash: r.hash, sig: r.sig, by: f.n });
      const hashes = new Map<number, string>();
      const problems = new Map<number, string[]>();
      let prev = GENESIS_HASH;
      for (const f of runs) {
        const { hash, memoSig: _memoSig, memoError: _memoError, ...body } = f;
        const h = await sha256Hex(f.prevHash + canonical(body));
        const bad: string[] = [];
        if (f.prevHash !== prev) bad.push(`Run ${f.n}: does not link to the run before it.`);
        if (h !== hash) bad.push(`Run ${f.n}: hash does not match its contents.`);
        if (bad.length) { ok = false; problems.set(f.n, bad); }
        hashes.set(f.n, hash);
        prev = hash;
      }
      const carry = new Map<string, boolean>();
      const total = runs.filter((f) => f.memoSig).length;
      let checked = 0;
      const ask = async (items: Array<{ sig: string; n: number; hash: string }>) => {
        const todo = items.filter((i) => !carry.has(`${i.sig}|${i.n}|${i.hash}`));
        await mapLimit(chunks(todo, 20), 3, async (batch) => {
          const r = await fetch("/api/receipts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: batch }) });
          const res = r.ok ? ((await r.json()) as { results: Array<{ matches: boolean }> }).results : [];
          batch.forEach((i, k) => carry.set(`${i.sig}|${i.n}|${i.hash}`, Boolean(res[k]?.matches)));
          checked += batch.length;
          setProgress(`Checked ${Math.min(checked, total)} of ${total} receipts on chain`);
        });
      };
      const has = (sig: string, n: number, hash: string) => carry.get(`${sig}|${n}|${hash}`) === true;
      await ask(runs.filter((f) => f.memoSig).map((f) => ({ sig: f.memoSig!, n: f.n, hash: hashes.get(f.n)! })));
      // A run whose own receipt did not carry its hash may have been posted again by a later run.
      await ask(runs.flatMap((f) => {
        const fix = repairs.get(f.n);
        const hash = hashes.get(f.n)!;
        return !(f.memoSig && has(f.memoSig, f.n, hash)) && fix && fix.hash === hash ? [{ sig: fix.sig, n: f.n, hash }] : [];
      }));
      for (const f of runs) {
        for (const l of problems.get(f.n) ?? []) say(l);
        const hash = hashes.get(f.n)!;
        if (f.memoSig && has(f.memoSig, f.n, hash)) { say(`Run ${f.n} (${runKind(f.n, f.trigger).label}): hash links and the on-chain receipt carries it.`); continue; }
        const fix = repairs.get(f.n);
        if (fix && fix.hash === hash && has(fix.sig, f.n, hash)) {
          say(`Run ${f.n} (${runKind(f.n, f.trigger).label}): hash links. Its own receipt did not land the first time, so run ${fix.by} posted it again. The repair is on chain.`);
          continue;
        }
        ok = false;
        say(`Run ${f.n}: no receipt on chain carries this run's hash.`);
      }
      const sigs = [...new Set(runs.flatMap((f) => f.owners.flatMap((o) => o.coins.filter(isHarvestTx).map((c) => c.tx!.signature))))];
      const seen: Record<string, ChainSeen> = {};
      await mapLimit(chunks(sigs, 100), 3, async (batch) => {
        const r = await fetch(`/api/landing?sigs=${batch.join(",")}`);
        if (r.ok) Object.assign(seen, await r.json());
      });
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
    setProgress(null);
    setDone(ok);
    setBusy(false);
  }

  return (
    <div>
      <button className="btn" onClick={run} disabled={busy}>{busy ? "Checking…" : "Check every run"}</button>
      <p className="mt-2 text-sm text-muted">This runs in your browser against the public data, reading each receipt from the Solana network. You can also run <code>npm run verify</code> from the repository.</p>
      {progress ? <p className="mt-4 text-sm num" data-testid="verify-progress" role="status">{progress}</p> : null}
      <ul className="mt-6 space-y-1 num" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
      {done !== null ? <p className={`mt-4 chip ${done ? "chip-green" : "chip-red"}`}>{done ? "Verified" : "Problems found"}</p> : null}
    </div>
  );
}
