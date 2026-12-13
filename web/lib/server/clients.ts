import "server-only";
import { Connection } from "@solana/web3.js";
import { CgClient } from "@agent/cg";
import { needEnv, env } from "./env";

export function rpc(): Connection {
  const url = env("SOLANA_RPC_URL") ?? (env("HELIUS_API_KEY") ? `https://mainnet.helius-rpc.com/?api-key=${env("HELIUS_API_KEY")}` : undefined);
  if (!url) throw new Error("SOLANA_RPC_URL is not set on the server");
  return new Connection(url, "confirmed");
}

/** A fresh client per request: caches responses only for that request. */
export const cgClient = (): CgClient => new CgClient(needEnv("CG_API_KEY"));
