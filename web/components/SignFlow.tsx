"use client";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { useState } from "react";

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? "Request failed.");
  return j as T;
}

/**
 * Ask the server for an unsigned transaction, have the wallet sign it, and send it through the relay, which
 * accepts only what Harvo builds plus the safety checks wallets add. A wallet that cannot sign alone sends it itself.
 */
export function useSigner() {
  const { signTransaction, sendTransaction, publicKey } = useWallet();
  const { connection } = useConnection();
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function signAndSend(transactionB64: string): Promise<string> {
    if (!publicKey) throw new Error("Connect a wallet that can sign first.");
    const tx = VersionedTransaction.deserialize(Buffer.from(transactionB64, "base64"));
    // A blockhash lasts about a minute. Stamp the transaction again right before the wallet opens.
    try {
      const fresh = await fetch("/api/blockhash", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
      if (fresh?.blockhash) tx.message.recentBlockhash = fresh.blockhash;
    } catch {
      /* keep the blockhash the server built with */
    }
    setStatus("Approve in your wallet within a minute…");
    // Sign in the wallet, then send through the relay. Phantom's own send step can fail with a bare
    // "Unexpected error" on phones, while its signing works; the relay accepts the safety steps it adds.
    if (!signTransaction) return await sendTransaction(tx, connection);
    const signed = await signTransaction(tx);
    setStatus("Sending…");
    const { signature } = await post<{ signature: string }>("/api/send", { transaction: Buffer.from(signed.serialize()).toString("base64") });
    return signature;
  }

  async function run<T>(fn: () => Promise<T>): Promise<T | null> {
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError((e as Error).message || "Something went wrong.");
      setStatus(null);
      return null;
    }
  }
  return { signAndSend, run, status, setStatus, error, canSign: Boolean(publicKey && (signTransaction || sendTransaction)), post };
}
