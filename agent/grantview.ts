import type { OwnerFile } from "./owners.js";
import type { OnChainState } from "./decide.js";
import type { Pack } from "./types.js";

export interface GrantRow {
  symbol: string;
  mint: string;
  /** Largest amount the owner allowed, in coin units. */
  budgetUnits: number;
  pack: Pack;
  packLabel: string;
  twinMint: string | null;
  /** What the token account says now, when it could be read. */
  budget?: BudgetState | null;
}

/** The permission on a token account right now, read from the chain. */
export type BudgetState =
  | { kind: "active"; leftUnits: number }
  | { kind: "used_up" }
  | { kind: "replaced" };

/** Is the agent still allowed to move this coin, and how much? Nothing left, or no permission, reads as used up. */
export function budgetState(chain: OnChainState, agent: string, decimals: number): BudgetState {
  if (chain.delegate === null || chain.delegatedAmount === 0n) return { kind: "used_up" };
  if (chain.delegate !== agent) return { kind: "replaced" };
  return { kind: "active", leftUnits: Number(chain.delegatedAmount) / 10 ** decimals };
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
export function grantView(f: OwnerFile, chain: Record<string, BudgetState | null> = {}): GrantView {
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
      budget: chain[c.mint] ?? null,
    })),
  };
}
