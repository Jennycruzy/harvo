"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { useState } from "react";
import { short } from "@/lib/format";

export function WalletButton() {
  const { wallets, wallet, publicKey, connect, disconnect, select, connecting } = useWallet();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (publicKey) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <span className="num rounded-full bg-panel px-4 py-2 font-semibold">{short(publicKey.toBase58())}</span>
        <button className="btn btn-quiet" onClick={() => disconnect()}>
          Disconnect
        </button>
      </div>
    );
  }
  const installed = wallets.filter((w) => w.readyState === "Installed");
  return (
    <div>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {connecting ? "Connecting…" : "Connect wallet"}
      </button>
      {open ? (
        <div className="card mt-3 max-w-sm">
          {installed.length === 0 ? (
            <p>No wallet found in this browser. Install Phantom, Solflare or Backpack, or paste an address to look without connecting.</p>
          ) : (
            <ul className="space-y-2">
              {installed.map((w) => (
                <li key={w.adapter.name}>
                  <button
                    className="btn btn-quiet w-full justify-start"
                    onClick={async () => {
                      setErr(null);
                      try {
                        select(w.adapter.name);
                        await w.adapter.connect();
                        await connect().catch(() => {});
                        setOpen(false);
                      } catch (e) {
                        setErr((e as Error).message || "Could not connect.");
                      }
                    }}
                  >
                    {w.adapter.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {err ? <p className="mt-2 text-sm text-[var(--red)]">{err}</p> : null}
        </div>
      ) : null}
      {wallet ? null : null}
    </div>
  );
}
