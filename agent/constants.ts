import { PublicKey } from "@solana/web3.js";

export const AGENT_ADDRESS = "Dq5ZA5gC12ZCsgkw7xm1SDkAoyM9jYi3tpq1sbrtmZmm";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const JUPITER_PROGRAM = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
export const COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
export const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const SYSTEM_PROGRAM = "11111111111111111111111111111111";

export const JUPITER_BASE = "https://lite-api.jup.ag/swap/v1";
export const CG_BASE = "https://pro-api.coingecko.com/api/v3";

/** Fixed limits from the product rules. */
export const LIMITS = {
  maxTxBytes: 1232,
  /** Largest gap between the Jupiter price and the CoinGecko price, percent. */
  maxPriceGapPct: 1,
  /** Largest trade as percent of the pool reserve. */
  maxPoolSharePct: 0.5,
  /** Fee plus rent the agent may pay in one harvest, lamports. */
  maxAgentCostLamports: 2_000_000,
  /** Rent for a new 165-byte token account, paid by the agent when it creates the owner's destination account. */
  newTokenAccountRentLamports: 2_039_280,
  /** Share of the sold value that must come back, percent. */
  minReturnPct: 99,
  /** Per leg. Two legs at 50 bps each guarantee at least 99% back on chain. */
  maxSlippageBps: 50,
  maxPriorityMicroLamports: 50_000,
  minGtScore: 40,
  /** The pool must hold at least this much. */
  minPoolReserveUsd: 1_000,
  /** The value sold must be at most this percent of the pool reserve. */
  maxSoldPoolSharePct: 1,
  /** A coin is listed once it carries at least this much loss, whatever it is worth now. */
  minListedLossUsd: 1,
} as const;
