import { Connection, Keypair } from "@solana/web3.js";
import { readFileSync } from "node:fs";

export function connection(): Connection {
  let url = process.env.SOLANA_RPC_URL;
  if (!url && process.env.HELIUS_API_KEY) {
    url = `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`;
  }
  if (!url) throw new Error("SOLANA_RPC_URL is not set");
  return new Connection(url, "confirmed");
}

export function loadKeypair(path: string): Keypair {
  const raw = JSON.parse(readFileSync(path, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

export async function withRetry<T>(fn: () => Promise<T>, tries = 3, baseMs = 400): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, baseMs * 2 ** i));
    }
  }
  throw last;
}
