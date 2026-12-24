import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  createApproveCheckedInstruction,
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { LIMITS, MEMO_PROGRAM, USDC_MINT, WSOL_MINT } from "./constants.js";
import { getQuote, getSwapIxs, routeLabels, toInstruction, type JupIx, type JupQuote, type JupSwapIxs, type QuoteParams } from "./jupiter.js";
import type { Pack } from "./types.js";

export interface HarvestParams {
  connection: Connection;
  agent: PublicKey;
  owner: PublicKey;
  mint: PublicKey;
  decimals: number;
  /** Token program that owns the coin's mint. */
  tokenProgram: PublicKey;
  amountRaw: bigint;
  pack: Pack;
  twinMint?: PublicKey;
  slippageBps: number;
  /** Put an owner Approve first. Only for dry runs and tests; the live grant is a separate transaction. */
  withApprove?: boolean;
  /** Delegate named by the in-transaction Approve. Defaults to the agent; tests use another address. */
  approveDelegate?: PublicKey;
  memo: string;
  cuLimit?: number;
  priorityMicroLamports?: number;
}

export interface HarvestBuild {
  tx: VersionedTransaction;
  tables: AddressLookupTableAccount[];
  accounts: {
    ownerCoinAta: PublicKey;
    ownerDestAta: PublicKey;
    destMint: PublicKey;
    agentCoinAta: PublicKey;
    agentWsolAta: PublicKey;
  };
  quote1: JupQuote;
  quote2: JupQuote | null;
  sameVenue: boolean;
  excludedDexes: string[];
  bytes: number;
}

/** Share of the sold value the owner is assured back on chain, from both legs' minimum-out amounts. */
export function minimumReturn(q1: JupQuote, q2: JupQuote | null): number {
  const leg = (q: JupQuote) => Number(q.otherAmountThreshold) / Number(q.outAmount);
  return q2 ? leg(q1) * leg(q2) : leg(q1);
}

export const tokenProgramFor = async (c: Connection, mint: PublicKey): Promise<PublicKey> => {
  const info = await c.getAccountInfo(mint);
  if (!info) throw new Error(`mint ${mint.toBase58()} not found`);
  if (info.owner.equals(TOKEN_PROGRAM_ID)) return TOKEN_PROGRAM_ID;
  if (info.owner.equals(TOKEN_2022_PROGRAM_ID)) return TOKEN_2022_PROGRAM_ID;
  throw new Error(`mint ${mint.toBase58()} has an unknown owner program`);
};

export const ata = (mint: PublicKey, owner: PublicKey, program: PublicKey): PublicKey =>
  getAssociatedTokenAddressSync(mint, owner, true, program);

/** Room for two routed swaps in one transaction. Some routes for newer coins use a little over 400,000. */
const HARVEST_CU_LIMIT = 700_000;

const SIZE_ATTEMPTS: Array<{ maxAccounts?: number; onlyDirectRoutes?: boolean }> = [
  {},
  { maxAccounts: 50 },
  { maxAccounts: 44 },
  { maxAccounts: 36 },
  { maxAccounts: 28, onlyDirectRoutes: true },
];

export async function buildHarvest(p: HarvestParams): Promise<HarvestBuild> {
  let lastErr: unknown;
  let tooBig: Error | null = null;
  for (const attempt of SIZE_ATTEMPTS) {
    try {
      const built = await buildOnce(p, attempt);
      if (built.bytes <= LIMITS.maxTxBytes) return built;
      lastErr = tooBig = new Error(`transaction is ${built.bytes} bytes, over the ${LIMITS.maxTxBytes} limit`);
    } catch (e) {
      lastErr = e;
    }
  }
  // A route was found but never fitted: say that, not whatever the last and smallest attempt ran into.
  throw tooBig ?? lastErr;
}

/** Jupiter saying there is no route, as opposed to not answering. */
export const NO_ROUTE_ERROR = /MARKET_NOT_FOUND|COULD_NOT_FIND_ANY_ROUTE|NO_ROUTES_FOUND/;

/** How much worse, as a share, the buy back may be on another venue before the best route is used instead. */
export const OTHER_VENUE_ALLOWANCE = 0.0025;

/**
 * The buy back quote. A venue the sell did not use is preferred, but only at about the same price:
 * for many newer coins the other pools are nearly empty and would give back far less.
 */
export async function buyBackQuote(q: QuoteParams, soldOn: string[], quote: typeof getQuote = getQuote): Promise<{ quote: JupQuote; sameVenue: boolean; excluded: string[] }> {
  const [other, best] = await Promise.all([quote({ ...q, excludeDexes: soldOn }).catch(() => null), quote(q).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))))]);
  if (best instanceof Error) {
    // Only when there is truly no open route may the other venue stand alone. After any other error its price cannot be compared, so try again.
    if (!other || !NO_ROUTE_ERROR.test(String(best))) throw best;
    return { quote: other, sameVenue: false, excluded: soldOn };
  }
  if (other && Number(other.outAmount) >= Number(best.outAmount) * (1 - OTHER_VENUE_ALLOWANCE)) return { quote: other, sameVenue: false, excluded: soldOn };
  return { quote: best, sameVenue: routeLabels(best).some((l) => soldOn.includes(l)), excluded: [] };
}

async function buildOnce(
  p: HarvestParams,
  size: { maxAccounts?: number; onlyDirectRoutes?: boolean },
): Promise<HarvestBuild> {
  const { agent, owner, mint, tokenProgram } = p;
  const wsol = new PublicKey(WSOL_MINT);
  const ownerCoinAta = ata(mint, owner, tokenProgram);
  const agentCoinAta = ata(mint, agent, tokenProgram);
  const agentWsolAta = ata(wsol, agent, TOKEN_PROGRAM_ID);

  // Where the proceeds land and which mint is bought.
  let destMint = mint;
  let destProgram = tokenProgram;
  if (p.pack === "twin") {
    if (!p.twinMint) throw new Error("twin pack needs a twin mint");
    destMint = p.twinMint;
    destProgram = await tokenProgramFor(p.connection, destMint);
  } else if (p.pack === "wait31") {
    destMint = new PublicKey(USDC_MINT);
    destProgram = TOKEN_PROGRAM_ID;
  }
  const ownerDestAta = ata(destMint, owner, destProgram);

  const ixs: TransactionInstruction[] = [];
  const created = new Set<string>();
  const addCreate = (a: PublicKey, walletOwner: PublicKey, m: PublicKey, prog: PublicKey) => {
    if (created.has(a.toBase58())) return;
    created.add(a.toBase58());
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(agent, a, walletOwner, m, prog));
  };

  let quote1: JupQuote;
  let quote2: JupQuote | null = null;
  let leg1: JupSwapIxs;
  let leg2: JupSwapIxs | null = null;
  let sameVenue = false;
  let excludedDexes: string[] = [];

  if (p.pack === "wait31") {
    quote1 = await getQuote({
      inputMint: mint.toBase58(),
      outputMint: USDC_MINT,
      amount: p.amountRaw.toString(),
      slippageBps: p.slippageBps,
      ...size,
    });
    leg1 = await getSwapIxs({ quote: quote1, user: agent.toBase58(), useTokenLedger: false, destinationTokenAccount: ownerDestAta.toBase58() });
  } else {
    quote1 = await getQuote({
      inputMint: mint.toBase58(),
      outputMint: WSOL_MINT,
      amount: p.amountRaw.toString(),
      slippageBps: p.slippageBps,
      ...size,
    });
    leg1 = await getSwapIxs({ quote: quote1, user: agent.toBase58(), useTokenLedger: false });
    excludedDexes = routeLabels(quote1);
    const q2base = { inputMint: WSOL_MINT, outputMint: destMint.toBase58(), amount: quote1.outAmount, slippageBps: p.slippageBps, ...size };
    ({ quote: quote2, sameVenue, excluded: excludedDexes } = await buyBackQuote(q2base, excludedDexes));
    leg2 = await getSwapIxs({ quote: quote2, user: agent.toBase58(), useTokenLedger: true, destinationTokenAccount: ownerDestAta.toBase58() });
  }

  ixs.push(
    ComputeBudgetProgram.setComputeUnitLimit({ units: p.cuLimit ?? HARVEST_CU_LIMIT }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: Math.min(p.priorityMicroLamports ?? 0, LIMITS.maxPriorityMicroLamports) }),
  );
  if (p.withApprove) {
    ixs.push(createApproveCheckedInstruction(ownerCoinAta, mint, p.approveDelegate ?? agent, owner, p.amountRaw, p.decimals, [], tokenProgram));
  }
  if (leg2) addCreate(agentWsolAta, agent, wsol, TOKEN_PROGRAM_ID);
  addCreate(agentCoinAta, agent, mint, tokenProgram);
  if (p.pack !== "same") addCreate(ownerDestAta, owner, destMint, destProgram);

  ixs.push(createTransferCheckedInstruction(ownerCoinAta, mint, agentCoinAta, agent, p.amountRaw, p.decimals, [], tokenProgram));

  const fromJup = (r: JupSwapIxs) => {
    for (const s of r.setupInstructions) {
      const target = s.accounts[1]?.pubkey;
      if (target && created.has(target)) continue;
      ixs.push(toInstruction(s));
    }
  };
  if (leg2?.tokenLedgerInstruction) ixs.push(toInstruction(leg2.tokenLedgerInstruction as JupIx));
  fromJup(leg1);
  ixs.push(toInstruction(leg1.swapInstruction));
  if (leg1.cleanupInstruction) ixs.push(toInstruction(leg1.cleanupInstruction));
  if (leg2) {
    fromJup(leg2);
    ixs.push(toInstruction(leg2.swapInstruction));
    if (leg2.cleanupInstruction) ixs.push(toInstruction(leg2.cleanupInstruction));
  }
  ixs.push(createCloseAccountInstruction(agentCoinAta, agent, agent, [], tokenProgram));
  ixs.push(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: agent, isSigner: true, isWritable: false }], data: Buffer.from(p.memo, "utf8") }));

  const assured = minimumReturn(quote1, quote2);
  if (assured < LIMITS.minReturnPct / 100 - 1e-9) {
    throw new Error(`slippage allows only ${(assured * 100).toFixed(2)}% back, below ${LIMITS.minReturnPct}%`);
  }
  const tableAddrs = [...new Set([...leg1.addressLookupTableAddresses, ...(leg2?.addressLookupTableAddresses ?? [])])];
  const tables = await loadTables(p.connection, tableAddrs, [leg1, leg2]);
  const { blockhash } = await p.connection.getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({ payerKey: agent, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(tables);
  const tx = new VersionedTransaction(msg);
  const bytes = tx.serialize().length;
  return { tx, tables, accounts: { ownerCoinAta, ownerDestAta, destMint, agentCoinAta, agentWsolAta }, quote1, quote2, sameVenue, excludedDexes, bytes };
}

async function loadTables(
  c: Connection,
  addrs: string[],
  responses: Array<JupSwapIxs | null>,
): Promise<AddressLookupTableAccount[]> {
  const known = new Map<string, string[]>();
  for (const r of responses) for (const [k, v] of Object.entries(r?.addressesByLookupTableAddress ?? {})) known.set(k, v);
  const out: AddressLookupTableAccount[] = [];
  for (const a of addrs) {
    const keys = known.get(a);
    if (keys) {
      out.push(new AddressLookupTableAccount({ key: new PublicKey(a), state: { deactivationSlot: BigInt("18446744073709551615"), lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: keys.map((k) => new PublicKey(k)) } }));
      continue;
    }
    const res = await c.getAddressLookupTable(new PublicKey(a));
    if (!res.value) throw new Error(`lookup table ${a} not found`);
    out.push(res.value);
  }
  return out;
}

/** Rebuild with a measured compute limit once a simulation has told us the real usage. */
export const withMeasuredLimit = (units: number): number => Math.min(1_400_000, Math.ceil(units * 1.25) + 5_000);

export interface RebuyParams {
  connection: Connection;
  agent: PublicKey;
  owner: PublicKey;
  /** Coin to buy back. */
  mint: PublicKey;
  tokenProgram: PublicKey;
  /** USDC to spend, raw units, taken from the owner's USDC account under the owner's allowance. */
  usdcRaw: bigint;
  slippageBps: number;
  withApprove?: boolean;
  memo: string;
}

export interface RebuyBuild {
  tx: VersionedTransaction;
  tables: AddressLookupTableAccount[];
  accounts: { ownerUsdcAta: PublicKey; ownerCoinAta: PublicKey; agentUsdcAta: PublicKey };
  quote: JupQuote;
  bytes: number;
}

/** After the waiting period: USDC from the owner's account, through the agent, into the coin in the owner's account. */
export async function buildRebuy(p: RebuyParams): Promise<RebuyBuild> {
  const usdc = new PublicKey(USDC_MINT);
  const ownerUsdcAta = ata(usdc, p.owner, TOKEN_PROGRAM_ID);
  const agentUsdcAta = ata(usdc, p.agent, TOKEN_PROGRAM_ID);
  const ownerCoinAta = ata(p.mint, p.owner, p.tokenProgram);
  const quote = await getQuote({ inputMint: USDC_MINT, outputMint: p.mint.toBase58(), amount: p.usdcRaw.toString(), slippageBps: p.slippageBps });
  const swap = await getSwapIxs({ quote, user: p.agent.toBase58(), useTokenLedger: false, destinationTokenAccount: ownerCoinAta.toBase58() });
  const ixs: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 0 }),
  ];
  if (p.withApprove) ixs.push(createApproveCheckedInstruction(ownerUsdcAta, usdc, p.agent, p.owner, p.usdcRaw, 6, [], TOKEN_PROGRAM_ID));
  ixs.push(
    createAssociatedTokenAccountIdempotentInstruction(p.agent, agentUsdcAta, p.agent, usdc, TOKEN_PROGRAM_ID),
    createAssociatedTokenAccountIdempotentInstruction(p.agent, ownerCoinAta, p.owner, p.mint, p.tokenProgram),
    createTransferCheckedInstruction(ownerUsdcAta, usdc, agentUsdcAta, p.agent, p.usdcRaw, 6, [], TOKEN_PROGRAM_ID),
  );
  for (const s of swap.setupInstructions) {
    const target = s.accounts[1]?.pubkey;
    if (target === agentUsdcAta.toBase58() || target === ownerCoinAta.toBase58()) continue;
    ixs.push(toInstruction(s));
  }
  ixs.push(toInstruction(swap.swapInstruction));
  if (swap.cleanupInstruction) ixs.push(toInstruction(swap.cleanupInstruction));
  ixs.push(createCloseAccountInstruction(agentUsdcAta, p.agent, p.agent, [], TOKEN_PROGRAM_ID));
  ixs.push(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: p.agent, isSigner: true, isWritable: false }], data: Buffer.from(p.memo, "utf8") }));
  const tables = await loadTables(p.connection, swap.addressLookupTableAddresses, [swap]);
  const { blockhash } = await p.connection.getLatestBlockhash("confirmed");
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: p.agent, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(tables));
  const bytes = tx.serialize().length;
  if (bytes > LIMITS.maxTxBytes) throw new Error(`transaction is ${bytes} bytes, over the ${LIMITS.maxTxBytes} limit`);
  if (minimumReturn(quote, null) < LIMITS.minReturnPct / 100 - 1e-9) throw new Error("slippage allows less than the minimum return");
  return { tx, tables, accounts: { ownerUsdcAta, ownerCoinAta, agentUsdcAta }, quote, bytes };
}
