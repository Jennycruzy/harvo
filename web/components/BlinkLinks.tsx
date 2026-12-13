"use client";
import { useEffect, useState } from "react";
import { dialUrl } from "@agent/actions";

const ACTIONS = [
  { path: "/api/actions/grant", label: "Give the agent a capped permission", short: "Grant" },
  { path: "/api/actions/topup", label: "Top up your harvest budget", short: "Top up" },
  { path: "/api/actions/revoke", label: "Revoke the permission", short: "Revoke" },
  { path: "/api/actions/dry-run", label: "Simulate a harvest on any wallet", short: "Dry run" },
];

/** Links to the Solana Actions (Blinks): open on dial.to, or copy the plain link into any Blink-aware wallet. */
export function BlinkLinks({ compact = false }: { compact?: boolean }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  if (!origin) return null;
  if (compact) {
    return (
      <p className="text-sm text-muted">
        Blinks:{" "}
        {ACTIONS.map((a) => (
          <a key={a.path} className="mr-3" href={dialUrl(origin + a.path)} target="_blank" rel="noreferrer">
            {a.short} on dial.to
          </a>
        ))}
      </p>
    );
  }
  return (
    <section className="mt-10" aria-labelledby="blinks">
      <h2 id="blinks" className="text-2xl font-bold">Use it from a link</h2>
      <p className="mt-1 text-muted">These are Solana Actions, also called Blinks. Open one on dial.to, or paste the plain link where your wallet or app supports them. Each one opens with no setup: the grant and revoke links work out your coins from the wallet you connect, and the dry run asks for an address and never asks you to sign.</p>
      <ul className="mt-4 space-y-3">
        {ACTIONS.map((a) => (
          <li key={a.path} className="card-line">
            <p className="font-semibold">{a.label}</p>
            <p className="mt-1">
              <a className="btn btn-quiet" href={dialUrl(origin + a.path)} target="_blank" rel="noreferrer">Open on dial.to</a>
            </p>
            <p className="mt-2 break-all text-sm text-muted">Plain link: <code>{origin + a.path}</code></p>
          </li>
        ))}
      </ul>
    </section>
  );
}
