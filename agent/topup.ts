import type { OwnerFile } from "./owners.js";
import type { RunFile } from "./record.js";

/** Said plainly wherever a used budget shows: it is by design, not a fault. */
export const TOPUP_LINE = "The budget was used, by design: one harvest per grant.";
export const BUDGET_WHY = "After the harvest the cost of the coin reset to the price it was bought back at, so it is no longer below cost and there is nothing left to harvest on it. Top up only for a coin that falls again.";

/** Coins of one owner whose harvest budget was used up in this run. */
export function spentCoins(run: RunFile | null | undefined, owner: string): Array<{ mint: string; symbol: string }> {
  return (run?.owners ?? [])
    .filter((o) => o.owner === owner)
    .flatMap((o) => o.coins.filter((c) => c.code === "BUDGET_SPENT").map((c) => ({ mint: c.mint, symbol: c.symbol })));
}

/** The grant request that renews every coin the owner already watches, with the same rules and the 1x default budget. */
export function topUpRequest(file: Pick<OwnerFile, "settings">): {
  owner: string;
  coins: Array<{ mint: string; symbol: string; multiple: number; pack: string; twinMint?: string; twinDecimals?: number }>;
  thresholdPct: number;
  minLossUsd: number;
  maxCostPct: number;
  country: string;
} {
  const s = file.settings;
  return {
    owner: s.owner,
    coins: s.coins.map((c) => ({ mint: c.mint, symbol: c.symbol, multiple: 1, pack: c.pack, ...(c.twinMint ? { twinMint: c.twinMint, twinDecimals: c.twinDecimals } : {}) })),
    thresholdPct: s.thresholdPct,
    minLossUsd: s.minLossUsd,
    maxCostPct: s.maxCostPct,
    country: s.country,
  };
}

/** Plain link to the Blink that renews the budget on these coins. Pass every coin the owner watches, so none is dropped. */
export const topUpPath = (mints: string[]): string => `/api/actions/topup?coins=${mints.join(",")}`;
