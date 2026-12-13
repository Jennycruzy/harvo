"use client";
import { useState } from "react";
import { canonical, GENESIS_HASH } from "@agent/canonical";
import type { RunFile, RunIndex } from "@agent/record";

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
      let prev = GENESIS_HASH;
      for (const e of idx.runs) {
        const f = (await (await fetch(`/api/runs?n=${e.n}`)).json()) as RunFile;
        const { hash, memoSig, ...body } = f;
        const h = await sha256Hex(f.prevHash + canonical(body));
        if (f.prevHash !== prev) { ok = false; say(`Run ${f.n}: does not link to the run before it.`); }
        if (h !== hash) { ok = false; say(`Run ${f.n}: hash does not match its contents.`); }
        prev = hash;
        if (!memoSig) { say(`Run ${f.n}: no on-chain receipt.`); continue; }
        const r = await (await fetch(`/api/receipt?sig=${memoSig}&n=${f.n}&hash=${hash}`)).json();
        if (r.matches) say(`Run ${f.n}: hash links and the on-chain receipt carries it.`);
        else { ok = false; say(`Run ${f.n}: the on-chain receipt was not found or does not match.`); }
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
