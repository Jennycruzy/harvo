import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { JUPITER_BASE } from "./constants.js";

export interface JupQuote {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: Array<{ swapInfo: { ammKey: string; label: string } }>;
  swapUsdValue?: string;
  [k: string]: unknown;
}

export interface JupIx {
  programId: string;
  accounts: Array<{ pubkey: string; isSigner: boolean; isWritable: boolean }>;
  data: string;
}

export interface JupSwapIxs {
  tokenLedgerInstruction?: JupIx | null;
  setupInstructions: JupIx[];
  swapInstruction: JupIx;
  cleanupInstruction?: JupIx | null;
  addressLookupTableAddresses: string[];
  addressesByLookupTableAddress?: Record<string, string[]> | null;
}

export interface QuoteParams {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps: number;
  excludeDexes?: string[];
  maxAccounts?: number;
  onlyDirectRoutes?: boolean;
}

async function jup<T>(path: string, init?: RequestInit): Promise<T> {
  let last = "";
  for (let i = 0; i < 3; i++) {
    const res = await fetch(JUPITER_BASE + path, init);
    if (res.ok) return (await res.json()) as T;
    last = `${res.status} ${(await res.text()).slice(0, 160)}`;
    if (res.status !== 429 && res.status < 500) break;
    await new Promise((r) => setTimeout(r, 400 * 2 ** i));
  }
  throw new Error(`Jupiter ${path.split("?")[0]} failed: ${last}`);
}

export function getQuote(p: QuoteParams): Promise<JupQuote> {
  const q = new URLSearchParams({
    inputMint: p.inputMint,
    outputMint: p.outputMint,
    amount: p.amount,
    slippageBps: String(p.slippageBps),
    restrictIntermediateTokens: "true",
  });
  if (p.excludeDexes?.length) q.set("excludeDexes", p.excludeDexes.join(","));
  if (p.maxAccounts) q.set("maxAccounts", String(p.maxAccounts));
  if (p.onlyDirectRoutes) q.set("onlyDirectRoutes", "true");
  return jup<JupQuote>(`/quote?${q.toString()}`);
}

export function getSwapIxs(args: {
  quote: JupQuote;
  user: string;
  useTokenLedger: boolean;
  destinationTokenAccount?: string;
}): Promise<JupSwapIxs> {
  return jup<JupSwapIxs>("/swap-instructions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      quoteResponse: args.quote,
      userPublicKey: args.user,
      wrapAndUnwrapSol: false,
      useTokenLedger: args.useTokenLedger,
      destinationTokenAccount: args.destinationTokenAccount,
      dynamicComputeUnitLimit: false,
    }),
  });
}

/** Ready-made swap transaction, used for the owner's own purchases (the agent never uses this). */
export function getSwapTransaction(args: { quote: JupQuote; user: string }): Promise<{ swapTransaction: string; lastValidBlockHeight: number }> {
  return jup("/swap", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quoteResponse: args.quote, userPublicKey: args.user, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true }),
  });
}

export function toInstruction(ix: JupIx): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(ix.data, "base64"),
  });
}

export const routeLabels = (q: JupQuote): string[] => [...new Set(q.routePlan.map((r) => r.swapInfo.label))];
