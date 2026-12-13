import "server-only";
import { PublicKey } from "@solana/web3.js";
import { parseWallet } from "./portfolio";
import type { GrantRequest } from "./grant";
import { cgClient } from "./clients";

/** Grant request from Blink URL parameters: coins=MINT,MINT & multiple=1..3 and optional rules. */
export async function grantFromQuery(q: URLSearchParams, owner: string): Promise<GrantRequest> {
  const mints = (q.get("coins") ?? "").split(",").filter(Boolean);
  if (!mints.length) throw new Error("Pick between 1 and 5 coins.");
  const cg = cgClient();
  const coins: GrantRequest["coins"] = [];
  for (const m of mints) {
    new PublicKey(m);
    const info = (await cg.tokenInfo(m)).json.data.attributes as unknown as { symbol?: string };
    coins.push({ mint: m, symbol: (info.symbol ?? m.slice(0, 4)).replace(/^\$/, ""), multiple: Number(q.get("multiple") ?? "1") });
  }
  parseWallet(owner);
  return {
    owner,
    coins,
    thresholdPct: Number(q.get("threshold") ?? "10"),
    minLossUsd: Number(q.get("minLoss") ?? "1"),
    maxCostPct: Number(q.get("maxCost") ?? "1"),
    country: "US",
  };
}

export const planError = (e: unknown): string | null => {
  const m = (e as Error).message ?? "";
  return /^(Pick|Threshold|Minimum|Cost|Budget|You hold|That is not|Too many|Could not price)/.test(m) || /Invalid public key/.test(m) ? m.replace(/Invalid public key.*/, "That is not a valid address.") : null;
};
