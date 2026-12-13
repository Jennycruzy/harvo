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
import { getQuote, getSwapIxs, routeLabels, toInstruction, type JupIx, type JupQuote, type JupSwapIxs } from "./jupiter.js";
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

/** Share of the sold value the owner is guaranteed back on chain, from both legs' minimum-out amounts. */
export function guaranteedReturn(q1: JupQuote, q2: JupQuote | null): number {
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

const SIZE_ATTEMPTS: Array<{ maxAccounts?: number; onlyDirectRoutes?: boolean }> = [
  {},
  { maxAccounts: 36 },
  { maxAccounts: 28, onlyDirectRoutes: true },
];

export async function buildHarvest(p: HarvestParams): Promise<HarvestBuild> {
  let lastErr: unknown;
  for (const attempt of SIZE_ATTEMPTS) {
    try {
      const built = await buildOnce(p, attempt);
      if (built.bytes <= LIMITS.maxTxBytes) return built;
      lastErr = new Error(`transaction is ${built.bytes} bytes, over the ${LIMITS.maxTxBytes} limit`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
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
    try {
      quote2 = await getQuote({ ...q2base, excludeDexes: excludedDexes });
    } catch {
      quote2 = await getQuote(q2base);
      sameVenue = true;
      excludedDexes = [];
    }
    leg2 = await getSwapIxs({ quote: quote2, user: agent.toBase58(), useTokenLedger: true, destinationTokenAccount: ownerDestAta.toBase58() });
  }

  ixs.push(
    ComputeBudgetProgram.setComputeUnitLimit({ units: p.cuLimit ?? 400_000 }),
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

  const guaranteed = guaranteedReturn(quote1, quote2);
  if (guaranteed < LIMITS.minReturnPct / 100 - 1e-9) {
    throw new Error(`slippage allows only ${(guaranteed * 100).toFixed(2)}% back, below ${LIMITS.minReturnPct}%`);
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
