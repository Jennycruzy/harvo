import type { OwnerFile } from "./owners.js";
import type { Pack } from "./types.js";

export interface GrantRow {
  symbol: string;
  mint: string;
  /** Largest amount the owner allowed, in coin units. */
  budgetUnits: number;
  pack: Pack;
  packLabel: string;
  twinMint: string | null;
}

export interface GrantView {
  owner: string;
  grantSig: string;
  hash: string;
  thresholdPct: number;
  minLossUsd: number;
  maxCostPct: number;
  country: string;
  rows: GrantRow[];
}

export const packLabel = (p: Pack): string =>
  p === "same" ? "Sell and buy the same coin back at once" : p === "twin" ? "Buy back a similar coin" : "Sell now, buy back after 31 days";

/** A grant file in the words the setup page uses. */
export function grantView(f: OwnerFile): GrantView {
  const s = f.settings;
  return {
    owner: s.owner,
    grantSig: f.grantSig,
    hash: f.hash,
    thresholdPct: s.thresholdPct,
    minLossUsd: s.minLossUsd,
    maxCostPct: s.maxCostPct,
    country: s.country,
    rows: s.coins.map((c) => ({
      symbol: c.symbol,
      mint: c.mint,
      budgetUnits: Number(c.budget) / 10 ** c.decimals,
      pack: c.pack,
      packLabel: packLabel(c.pack),
      twinMint: c.twinMint ?? null,
    })),
  };
}
