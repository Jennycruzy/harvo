"use client";
import { useState } from "react";

/** Questions the run file can always answer, one tap each. */
export const SUGGESTED = ["Why this coin?", "What was it worth?", "What did it cost?", "What did I keep?"];

export function AskWhy({ n }: { n: number }) {
  const [q, setQ] = useState("");
  const [a, setA] = useState<{ answer: string; source: string; field?: string; topic?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function ask(text: string) {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ n, q: text }) });
      const j = await r.json();
      if (!r.ok) setErr(j.error); else setA(j);
    } catch { setErr("Could not reach the server."); }
    setBusy(false);
  }
  return (
    <section className="card mt-6" aria-labelledby="ask">
      <h3 id="ask" className="text-lg font-bold">Ask why</h3>
      <p className="text-sm text-muted">Answers come only from this run&apos;s stored record.</p>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
        <label className="sr-only" htmlFor="q">Your question</label>
        <input id="q" type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example: how much was it worth?" className="min-w-[220px] flex-1" />
        <button className="btn" disabled={busy || !q.trim()}>Ask</button>
      </form>
      {a?.topic === "other" ? <p className="mt-3 text-sm font-semibold" data-testid="ask-try">Try one of these:</p> : null}
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Suggested questions">
        {SUGGESTED.map((t) => (
          <li key={t}><button type="button" className="btn btn-quiet" disabled={busy} onClick={() => { setQ(t); void ask(t); }}>{t}</button></li>
        ))}
      </ul>
      {err ? <p className="mt-3 font-semibold text-[var(--red)]" role="alert">{err}</p> : null}
      {a ? <div className="mt-3" aria-live="polite"><p>{a.answer}</p>{a.topic === "other" ? null : <p className="mt-1 text-sm text-muted">{a.source}{a.field ? ` From the run field: ${a.field}.` : ""}</p>}</div> : null}
    </section>
  );
}
