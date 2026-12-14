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
 * Ask the server for an unsigned transaction and have the wallet sign and send it itself. Wallets such as
 * Phantom may add their own safety instructions when they sign, so the wallet sends what it signed. Only a
 * wallet that can sign but not send falls back to the server relay, which accepts only what Harvo builds.
 */
export function useSigner() {
  const { signTransaction, sendTransaction, publicKey, wallet } = useWallet();
  const { connection } = useConnection();
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function signAndSend(transactionB64: string): Promise<string> {
    if (!publicKey) throw new Error("Connect a wallet that can sign first.");
    const tx = VersionedTransaction.deserialize(Buffer.from(transactionB64, "base64"));
    setStatus("Waiting for your wallet…");
    const sendsItself = Boolean((wallet?.adapter as { wallet?: { features?: Record<string, unknown> } } | undefined)?.wallet?.features?.["solana:signAndSendTransaction"]);
    if (sendsItself || !signTransaction) return await sendTransaction(tx, connection);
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
