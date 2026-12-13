import { Connection, PublicKey } from "@solana/web3.js";
import { AGENT_ADDRESS } from "./constants.js";
import { loadOwners } from "./owners.js";
import { readIndex } from "./record.js";
import { readTokenAccount } from "./onchain.js";

export interface Health {
  checkedAt: string;
  lastRunAgeMin: number | null;
  lastRunSlot: string | null;
  agentSol: number | null;
  owners: Array<{ owner: string; coins: Array<{ symbol: string; balance: string; delegateIsAgent: boolean; delegatedAmount: string }> }>;
  problems: string[];
}

export async function health(c: Connection, root: string, ownersDir: string, now = new Date()): Promise<Health> {
  const problems: string[] = [];
  const last = readIndex(root).runs.at(-1);
  const lastRunAgeMin = last ? Math.round((now.getTime() - Date.parse(last.slot)) / 60_000) : null;
  if (lastRunAgeMin === null || lastRunAgeMin > 35) problems.push("last run is older than 35 minutes");
  let agentSol: number | null = null;
  try {
    agentSol = (await c.getBalance(new PublicKey(AGENT_ADDRESS))) / 1e9;
    if (agentSol < 0.01) problems.push("agent SOL is below 0.01");
  } catch {
    problems.push("could not read agent balance");
  }
  const owners: Health["owners"] = [];
  for (const f of loadOwners(ownersDir)) {
    const coins = [];
    for (const coin of f.settings.coins) {
      try {
        const s = await readTokenAccount(c, coin.ata);
        const delegateIsAgent = s.delegate === AGENT_ADDRESS;
        if (!delegateIsAgent) problems.push(`${coin.symbol}: permission is not held by the agent`);
        coins.push({ symbol: coin.symbol, balance: s.balance.toString(), delegateIsAgent, delegatedAmount: s.delegatedAmount.toString() });
      } catch {
        problems.push(`${coin.symbol}: could not read token account`);
      }
    }
    owners.push({ owner: f.settings.owner, coins });
  }
  return { checkedAt: now.toISOString(), lastRunAgeMin, lastRunSlot: last?.slot ?? null, agentSol, owners, problems };
}
