import "server-only";
import { AGENT_ADDRESS } from "@agent/constants";
import { budgetState, type BudgetState } from "@agent/grantview";
import type { OwnerFile } from "@agent/owners";
import { readTokenAccount } from "@agent/onchain";
import { cgClient, rpc } from "./clients";

/** Today's CoinGecko price of each coin of a grant, when it can be read. A coin without a price is left out. */
export async function pricesFor(file: OwnerFile): Promise<Record<string, number>> {
  try {
    const r = await cgClient().tokenPrices(file.settings.coins.map((c) => c.mint));
    const prices = r.json.data.attributes.token_prices;
    const out: Record<string, number> = {};
    for (const c of file.settings.coins) if (prices[c.mint] != null && Number.isFinite(Number(prices[c.mint]))) out[c.mint] = Number(prices[c.mint]);
    return out;
  } catch {
    return {};
  }
}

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
