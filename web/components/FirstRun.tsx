"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Chip } from "./Chip";
import { solscanTx, usd } from "@/lib/format";

interface First { run: number; coins: Array<{ mint: string; symbol: string; code: string; sentence: string; lossUsd: number | null; costUsd: number | null; tx: string | null; card?: string | null }> }

const EVERY_MS = 8_000;
const GIVE_UP_MS = 6 * 60_000;

/** Waits for the agent's first look at a new permission and shows what it did. */
export function FirstRun({ owner, hash, signedAt }: { owner: string; hash: string; signedAt: number }) {
  const [first, setFirst] = useState<First | null>(null);
  const [late, setLate] = useState(false);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        // A minute of room for a phone whose clock is off.
        const r = await fetch(`/api/first-run?owner=${owner}&hash=${hash}&since=${signedAt - 60_000}`, { cache: "no-store" });
        const j = r.ok ? await r.json() : null;
        if (!live) return;
        if (j?.run) return setFirst(j as First);
      } catch {
        /* asked again below */
      }
      if (!live) return;
      if (Date.now() - signedAt > GIVE_UP_MS) setLate(true);
      else timer = setTimeout(ask, EVERY_MS);
    };
    timer = setTimeout(ask, EVERY_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [owner, hash, signedAt]);

  if (late && !first) return <p className="mt-2 text-sm" data-testid="first-run">The agent has not reported yet. It checks every 30 minutes, and the result will be on the <Link href="/app/runs">runs page</Link>.</p>;
  if (!first) return <p className="mt-2 text-sm" data-testid="first-run">The agent is checking your coins now. This usually takes two to three minutes. You can stay here or close the page; the agent carries on either way.</p>;
  return (
    <div className="mt-3" data-testid="first-run">
      <p className="font-bold">The agent has checked your coins.</p>
      <ul className="mt-2 space-y-2">
        {first.coins.map((c) => (
          <li key={c.mint} className="flex flex-wrap items-center gap-2">
            <Chip code={c.code} />
            <span>
              <strong>{c.symbol}</strong>: {c.sentence}
              {c.code === "HARVESTED" && c.lossUsd !== null ? ` Loss booked: ${usd(c.lossUsd)}.${c.costUsd !== null ? ` Cost: about ${usd(c.costUsd)}.` : ""}` : ""}
              {c.tx ? <> <a href={solscanTx(c.tx)} target="_blank" rel="noreferrer">See it on Solscan ↗</a></> : null}
              {c.card ? <> <Link href={`/h/${c.card}`}>Share this harvest</Link></> : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted">It keeps checking every 30 minutes. <Link href={`/app/runs/${first.run}`}>See the numbers behind this check</Link></p>
    </div>
  );
}
