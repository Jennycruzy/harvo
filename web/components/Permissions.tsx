"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useState } from "react";
import { useSigner } from "./SignFlow";
import { short, units } from "@/lib/format";

interface Perm { mint: string; account: string; delegatedAmount: string; decimals: number; balance: string }

export function Permissions() {
  const { publicKey } = useWallet();
  const { signAndSend, run, status, setStatus, error, post } = useSigner();
  const [perms, setPerms] = useState<Perm[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const owner = publicKey?.toBase58();

  const load = useCallback(async () => {
    if (!owner) return;
    const r = await fetch(`/api/permissions?wallet=${owner}`);
    const j = await r.json();
    setPerms(r.ok ? j.permissions : []);
  }, [owner]);
  useEffect(() => { void load(); }, [load]);
  // After a permission is signed on this page, read the chain again while the transaction confirms.
  useEffect(() => {
    const again = () => [3000, 8000, 15000].forEach((ms) => setTimeout(() => void load(), ms));
    window.addEventListener("harvo:signed", again);
    return () => window.removeEventListener("harvo:signed", again);
  }, [load]);

  if (!owner) return null;
  return (
    <section className="mt-10" aria-labelledby="perm">
      <h2 id="perm" className="text-2xl font-bold">Your permissions</h2>
      {perms === null ? <p className="mt-2 text-muted">Reading your token accounts…</p> : perms.length === 0 ? <p className="mt-2 text-muted">The agent holds no permission on your coins.</p> : (
        <ul className="mt-3 space-y-3">
          {perms.map((p) => (
            <li key={p.account} className="card-line flex flex-wrap items-center justify-between gap-3">
              <span className="num">{short(p.mint)}: up to {units(Number(p.delegatedAmount) / 10 ** p.decimals)} can still be moved</span>
              <button
                className="btn btn-quiet"
                disabled={!!status}
                onClick={async () => {
                  const sig = await run(async () => {
                    const built = await post<{ transaction: string }>("/api/revoke", { owner, mints: [p.mint] });
                    return signAndSend(built.transaction);
                  });
                  if (sig) { setMsg(`Revoked. ${short(sig)}`); setStatus(null); setTimeout(load, 4000); }
                }}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
      {status ? <p className="mt-2 text-muted" role="status">{status}</p> : null}
      {msg ? <p className="mt-2 font-semibold" role="status">{msg}</p> : null}
      {error ? <p className="mt-2 font-semibold text-[var(--red)]" role="alert">{error}</p> : null}
    </section>
  );
}
