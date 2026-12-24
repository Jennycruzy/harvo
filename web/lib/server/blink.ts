import "server-only";
import { PublicKey } from "@solana/web3.js";
import { parseWallet } from "./portfolio";
import type { GrantRequest } from "./grant";
import { NONE_BELOW_COST, NO_PERMISSION, agentDelegations, pickGrantCoins } from "@agent/actions";
import { STANDARD_COST_PCT } from "@agent/limits";
import { TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "@agent/constants";
import { portfolio } from "./portfolio";
import { cgClient, rpc } from "./clients";
import { resetsFor } from "./resets";

/** Grant request from Blink URL parameters: coins=MINT,MINT & multiple=1..3 and optional rules. */
export async function grantFromQuery(q: URLSearchParams, owner: string): Promise<GrantRequest> {
  const mints = (q.get("coins") ?? "").split(",").filter(Boolean);
  const cg = cgClient();
  const coins: GrantRequest["coins"] = [];
  // A link cannot show the dollar cost before signing, so a higher limit can only be approved on the setup page.
  const maxCostPct = Number(q.get("maxCost") ?? String(STANDARD_COST_PCT));
  if (maxCostPct > STANDARD_COST_PCT) throw new Error(`Cost limit in a link can be at most ${STANDARD_COST_PCT}%. Approve a higher one on the Harvo setup page.`);
  const multiple = Number(q.get("multiple") ?? "1");
  if (!mints.length) {
    // No coins named: take the account's own eligible coins below cost, the same way the app lists them.
    const picked = pickGrantCoins((await portfolio(rpc(), cg, owner, 8, await resetsFor(owner))).rows);
    if (!picked.length) throw new Error(NONE_BELOW_COST);
    for (const p of picked) coins.push({ mint: p.mint, symbol: p.symbol, multiple });
  }
  for (const m of mints) {
    new PublicKey(m);
    const info = (await cg.tokenInfo(m)).json.data.attributes as unknown as { symbol?: string };
    coins.push({ mint: m, symbol: (info.symbol ?? m.slice(0, 4)).replace(/^\$/, ""), multiple });
  }
  parseWallet(owner);
  return {
    owner,
    coins,
    thresholdPct: Number(q.get("threshold") ?? "10"),
    minLossUsd: Number(q.get("minLoss") ?? "1"),
    maxCostPct,
    country: "US",
  };
}

export const planError = (e: unknown): string | null => {
  const m = (e as Error).message ?? "";
  return /^(Pick|Threshold|Minimum|Cost|Budget|You hold|That is not|Too many|Could not price|None of your|The agent holds no)/.test(m) || /Invalid public key/.test(m) ? m.replace(/Invalid public key.*/, "That is not a valid address.") : null;
};

/** Mints where the agent holds the permission on this account right now. */
export async function delegatedMints(owner: string): Promise<string[]> {
  const c = rpc();
  const out: Array<{ mint: string; delegate: string | null; delegatedAmount: string }> = [];
  for (const program of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const res = await c.getParsedTokenAccountsByOwner(new PublicKey(owner), { programId: new PublicKey(program) });
    for (const a of res.value) {
      const i = a.account.data.parsed.info;
      out.push({ mint: i.mint, delegate: i.delegate ?? null, delegatedAmount: i.delegatedAmount?.amount ?? "0" });
    }
  }
  const mints = agentDelegations(out);
  if (!mints.length) throw new Error(NO_PERMISSION);
  return mints.slice(0, 5);
}
