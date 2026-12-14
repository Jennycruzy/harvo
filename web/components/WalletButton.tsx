"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { useState } from "react";
import { short } from "@/lib/format";

/** Links that reopen this exact page inside a wallet app's own browser, where the wallet can connect. */
export function walletBrowseLinks(href = typeof window === "undefined" ? "" : window.location.href) {
  const url = encodeURIComponent(href);
  const ref = encodeURIComponent(href ? new URL(href).origin : "");
  return [
    { name: "Phantom", href: `https://phantom.app/ul/browse/${url}?ref=${ref}` },
    { name: "Solflare", href: `https://solflare.com/ul/v1/browse/${url}?ref=${ref}` },
  ];
}

export function WalletButton() {
  const { wallets, publicKey, connect, disconnect, select, connecting } = useWallet();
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
            <div>
              <p>No wallet in this browser. On a phone, open this page inside your wallet app:</p>
              <div className="mt-3 flex flex-col gap-2">
                {walletBrowseLinks().map((l) => (
                  <a key={l.name} className="btn w-full justify-center" href={l.href}>
                    Open in {l.name}
                  </a>
                ))}
              </div>
              <p className="mt-3 text-sm text-muted">On a computer, install Phantom, Solflare or Backpack. Or paste an address to look without connecting.</p>
            </div>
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
    </div>
  );
}
