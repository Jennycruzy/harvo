import "server-only";
import { AGENT_ADDRESS } from "@agent/constants";
import { budgetState, type BudgetState } from "@agent/grantview";
import type { OwnerFile } from "@agent/owners";
import { readTokenAccount } from "@agent/onchain";
import { rpc } from "./clients";

/** The permission on each coin of a grant as the chain shows it now. A coin the chain cannot be asked about is left out. */
export async function chainBudgets(file: OwnerFile): Promise<Record<string, BudgetState | null>> {
  const c = rpc();
  const out: Record<string, BudgetState | null> = {};
  await Promise.all(
    file.settings.coins.map(async (coin) => {
      try {
        out[coin.mint] = budgetState(await readTokenAccount(c, coin.ata), AGENT_ADDRESS, coin.decimals);
      } catch {
        out[coin.mint] = null;
      }
    }),
  );
  return out;
}
