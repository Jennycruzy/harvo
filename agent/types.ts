export type Pack = "same" | "twin" | "wait31";

export interface CoinSetting {
  mint: string;
  symbol: string;
  decimals: number;
  /** Owner token account that carries the permission. */
  ata: string;
  /** Largest amount (raw units) the owner granted for this coin. */
  budget: string;
  pack: Pack;
  twinMint?: string;
  twinDecimals?: number;
}

export interface Settings {
  owner: string;
  coins: CoinSetting[];
  /** Loss in percent of cost before the agent acts, e.g. 10. */
  thresholdPct: number;
  minLossUsd: number;
  /** Highest round-trip cost in percent of the sold value. */
  maxCostPct: number;
  country: "US" | "UK" | "CA" | "AU" | "OTHER";
}

export type OutcomeCode =
  | "HARVESTED"
  | "NOTHING_TO_DO"
  | "BELOW_MIN_LOSS"
  | "COST_ABOVE_LIMIT"
  | "COST_VS_LOSS"
  | "PRICE_GAP"
  | "SIZE_CAP"
  | "SAFETY_CHECK"
  | "COST_UNKNOWN"
  | "BUDGET_SPENT"
  | "DELEGATE_REPLACED"
  | "REVOKED"
  | "ALREADY_TODAY"
  | "TOKEN2022_UNSUPPORTED"
  | "FAILED_RPC"
  | "NO_ROUTE"
  | "NOT_TRADABLE"
  | "DROPPED"
  | "MISSED"
  | "PENDING"
  | "WOULD_HARVEST"
  | "REBUY_SCHEDULED"
  | "REBOUGHT"
  | "REBUY_BLOCKED"
  | `SIM_FAILED:${string}`;

export interface TokenInfo {
  gtScore: number | null;
  mintAuthority: "yes" | "no" | "unknown";
  freezeAuthority: "yes" | "no" | "unknown";
  isHoneypot: "yes" | "no" | "unknown";
  categories: string[];
  categoryIds: string[];
  coingeckoCoinId: string | null;
}

export interface CgRef {
  endpoint: string;
  sha256: string;
  fields: Record<string, unknown>;
}
