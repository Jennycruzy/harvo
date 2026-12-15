"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { dialUrl } from "@agent/actions";
import { BUDGET_WHY, TOPUP_LINE, topUpPath } from "@agent/topup";

export interface Budget {
  spent: Array<{ mint: string; symbol: string }>;
  topUp: { owner: string; coins: unknown[]; thresholdPct: number; minLossUsd: number; maxCostPct: number; country: string } | null;
  watched: string[];
}

/** Which of this wallet's coins have used up their harvest budget, from the public record. */
export function useBudget(owner: string | null): Budget | null {
  const [b, setB] = useState<Budget | null>(null);
  useEffect(() => {
    if (!owner) return setB(null);
    let live = true;
    fetch(`/api/budget?owner=${encodeURIComponent(owner)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && setB(j))
      .catch(() => live && setB(null));
    return () => {
      live = false;
    };
  }, [owner]);
  return b;
}

/** The plain line for a coin whose budget is used up, with the Blink and the setup page as the two ways to top up. */
export function TopUpHint({ watched, className = "", inSetup = false, noLine = false }: { watched: string[]; className?: string; inSetup?: boolean; noLine?: boolean }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <p className={`rounded-2xl bg-white p-3 text-sm ${className}`} data-topup>
      {inSetup || noLine ? null : <><strong>{TOPUP_LINE}</strong> {BUDGET_WHY} </>}
      {origin && watched.length ? (
        <a href={dialUrl(origin + topUpPath(watched))} target="_blank" rel="noreferrer">Top up with a Blink on dial.to ↗</a>
      ) : null}
      {inSetup ? null : <>{origin && watched.length ? " · " : null}<Link href="/app/setup">Top up on the setup page</Link></>}
    </p>
  );
}

/** A Top up button that opens the Blink for these coins on dial.to; the setup page has the in-page button once a wallet is connected. */
export function TopUpButton({ watched }: { watched: string[] }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  if (!origin) return null;
  return <a className="btn btn-quiet mt-2" href={dialUrl(origin + topUpPath(watched))} target="_blank" rel="noreferrer">Top up</a>;
}
