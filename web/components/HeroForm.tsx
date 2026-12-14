"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** The first-screen action: paste any wallet, see its coins below cost and a simulated harvest. Read only. */
export function HeroForm() {
  const router = useRouter();
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mt-8 flex max-w-[540px] flex-col gap-2.5 rounded-[22px] bg-white p-2.5 shadow-[0_1px_0_rgba(10,16,51,.06),0_12px_32px_-12px_rgba(22,54,232,.35)] sm:flex-row sm:rounded-full sm:p-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!v.trim()) return;
        setBusy(true);
        router.push(`/app/dry-run?wallet=${encodeURIComponent(v.trim())}`);
      }}
    >
      <label className="sr-only" htmlFor="hero-wallet">Solana wallet address</label>
      <input id="hero-wallet" type="text" value={v} onChange={(e) => setV(e.target.value)} placeholder="Paste any Solana wallet address"
        className="!min-h-[52px] flex-1 !border-0 !bg-transparent !px-4 !shadow-none" autoComplete="off" spellCheck={false} />
      <button className="btn min-h-[52px] px-6" type="submit" disabled={busy}>{busy ? "Opening…" : "Check my wallet"}</button>
    </form>
  );
}
