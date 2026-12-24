import {
  ATA_PROGRAM,
  COMPUTE_BUDGET_PROGRAM,
  JUPITER_PROGRAM,
  LIMITS,
  MEMO_PROGRAM,
  TOKEN_2022_PROGRAM,
  TOKEN_PROGRAM,
} from "./constants.js";
import type { Pack } from "./types.js";

export interface AccountState {
  lamports: bigint;
  /** Program that owns the account. */
  program: string;
  token?: { owner: string; mint: string; amount: bigint };
}
export type StateMap = Map<string, AccountState | null>;

export interface AnalyzedIx {
  programId: string;
  keys: Array<{ pubkey: string; isSigner: boolean; isWritable: boolean }>;
  data: Uint8Array;
}

export interface CheckResult {
  name: string;
  pass: boolean;
  detail: string;
}

export interface CheckInput {
  simErr: unknown;
  pre: StateMap;
  post: StateMap;
  ixs: AnalyzedIx[];
  signers: string[];
  owner: string;
  agent: string;
  ownerSrcAta: string;
  ownerDestAta: string;
  agentCoinAta: string;
  agentWsolAta: string;
  amountRaw: bigint;
  pack: Pack;
  /** Sold value and received value in USD at CoinGecko prices (twin and 31-day packs). */
  soldValueUsd: number;
  receivedValueUsd: number | null;
  /** Share of the sold value that must come back, percent. The standard share when left out. */
  minReturnPct?: number;
  /** The owner permission is inside this transaction (dry runs and tests only). */
  withApprove: boolean;
  /** The destination account did not exist before and the agent pays its rent. */
  destAtaCreated: boolean;
}

const ALLOWED_PROGRAMS = new Set([
  COMPUTE_BUDGET_PROGRAM,
  ATA_PROGRAM,
  TOKEN_PROGRAM,
  TOKEN_2022_PROGRAM,
  JUPITER_PROGRAM,
  MEMO_PROGRAM.toBase58(),
]);

const TOKEN_TRANSFER_CHECKED = 12;
const TOKEN_CLOSE_ACCOUNT = 9;
const TOKEN_APPROVE_CHECKED = 13;
const TOKEN_SYNC_NATIVE = 17;

export interface Analysis {
  unknownPrograms: string[];
  transfers: Array<{ source: string; destination: string; authority: string; amount: bigint }>;
  approves: Array<{ source: string; delegate: string; authority: string; amount: bigint }>;
  closes: Array<{ account: string; destination: string; authority: string }>;
  otherTokenIx: number[];
  ownerSigns: boolean;
}

export function analyze(ixs: AnalyzedIx[], signers: string[], owner: string): Analysis {
  const a: Analysis = { unknownPrograms: [], transfers: [], approves: [], closes: [], otherTokenIx: [], ownerSigns: signers.includes(owner) };
  for (const ix of ixs) {
    if (!ALLOWED_PROGRAMS.has(ix.programId)) {
      if (!a.unknownPrograms.includes(ix.programId)) a.unknownPrograms.push(ix.programId);
      continue;
    }
    if (ix.programId !== TOKEN_PROGRAM && ix.programId !== TOKEN_2022_PROGRAM) continue;
    const kind = ix.data[0] ?? -1;
    const k = ix.keys.map((x) => x.pubkey);
    if (kind === TOKEN_TRANSFER_CHECKED) {
      // accounts: source, mint, destination, authority
      a.transfers.push({ source: k[0]!, destination: k[2]!, authority: k[3]!, amount: readU64(ix.data, 1) });
    } else if (kind === TOKEN_APPROVE_CHECKED) {
      // accounts: source, mint, delegate, owner
      a.approves.push({ source: k[0]!, delegate: k[2]!, authority: k[3]!, amount: readU64(ix.data, 1) });
    } else if (kind === TOKEN_CLOSE_ACCOUNT) {
      a.closes.push({ account: k[0]!, destination: k[1]!, authority: k[2]! });
    } else if (kind !== TOKEN_SYNC_NATIVE) {
      a.otherTokenIx.push(kind);
    }
  }
  return a;
}

function readU64(data: Uint8Array, offset: number): bigint {
  return Buffer.from(data).readBigUInt64LE(offset);
}

const amountOf = (m: StateMap, key: string): bigint => m.get(key)?.token?.amount ?? 0n;
const lamportsOf = (m: StateMap, key: string): bigint => m.get(key)?.lamports ?? 0n;

/** Every check from the simulation. All must pass or nothing is sent. */
export function runChecks(i: CheckInput): CheckResult[] {
  const out: CheckResult[] = [];
  const add = (name: string, pass: boolean, detail: string) => out.push({ name, pass, detail });
  const an = analyze(i.ixs, i.signers, i.owner);

  // 1. The simulation itself.
  add("simulation", i.simErr === null || i.simErr === undefined, i.simErr ? JSON.stringify(i.simErr).slice(0, 200) : "no error");

  // 2. Value comes back.
  const minReturn = i.minReturnPct ?? LIMITS.minReturnPct;
  // The standard share is not repeated in the text; one the owner approved is.
  const share = minReturn === LIMITS.minReturnPct ? "" : ` (${minReturn}%)`;
  if (i.pack === "same") {
    const before = amountOf(i.pre, i.ownerSrcAta);
    const after = amountOf(i.post, i.ownerSrcAta);
    const floor = before - i.amountRaw + (i.amountRaw * BigInt(Math.round(minReturn * 100))) / 10_000n;
    add("return", after >= floor, `owner balance ${before} -> ${after}, needs at least ${floor}${share}`);
  } else {
    const got = i.receivedValueUsd;
    const need = (i.soldValueUsd * minReturn) / 100;
    add("return", got !== null && got >= need, got === null ? "received value unknown" : `received $${got.toFixed(6)}, needs at least $${need.toFixed(6)}${share}`);
  }

  // 3. The owner never pays.
  const ownerBefore = lamportsOf(i.pre, i.owner);
  const ownerAfter = lamportsOf(i.post, i.owner);
  add("owner_sol", ownerBefore === ownerAfter, `owner SOL ${ownerBefore} -> ${ownerAfter} lamports`);

  // 4. The agent keeps nothing behind.
  const wsolAfter = amountOf(i.post, i.agentWsolAta);
  const coinAtaAfter = i.post.get(i.agentCoinAta) ?? null;
  const coinAtaClosed = coinAtaAfter === null || coinAtaAfter.lamports === 0n;
  add("agent_clean", wsolAfter === 0n && coinAtaClosed, `agent wSOL ${wsolAfter}, agent coin account ${coinAtaClosed ? "closed" : "still open"}`);

  // 5. The only outflow from owner accounts is the one transfer.
  const ownerTransfers = an.transfers.filter((t) => ownerOwned(i, t.source));
  const goodTransfer =
    ownerTransfers.length === 1 &&
    ownerTransfers[0]!.source === i.ownerSrcAta &&
    ownerTransfers[0]!.amount === i.amountRaw &&
    ownerTransfers[0]!.authority === i.agent;
  const approveOk = i.withApprove
    ? an.approves.length === 1 && an.approves[0]!.source === i.ownerSrcAta && an.approves[0]!.delegate === i.agent && an.approves[0]!.amount === i.amountRaw
    : an.approves.length === 0;
  const signerOk = i.withApprove ? true : !an.ownerSigns;
  const closeOk = an.closes.every((c) => c.account === i.agentCoinAta && c.destination === i.agent && c.authority === i.agent);
  add(
    "owner_outflow",
    goodTransfer && approveOk && signerOk && closeOk && an.otherTokenIx.length === 0,
    `transfers from owner accounts: ${ownerTransfers.length}, approves: ${an.approves.length}, owner signs: ${an.ownerSigns}, other token instructions: ${an.otherTokenIx.length}`,
  );

  // 6. Nothing outside the expected set is debited.
  const stray: string[] = [];
  for (const [key, before] of i.pre) {
    const after = i.post.get(key);
    if (!before || !after) continue;
    if (before.program === "11111111111111111111111111111111" && key !== i.agent && after.lamports < before.lamports) stray.push(`${key} SOL`);
    if (before.token && after.token && before.token.owner === i.owner && key !== i.ownerSrcAta && after.token.amount < before.token.amount) stray.push(`${key} token`);
  }
  add(
    "no_other_debit",
    stray.length === 0 && an.unknownPrograms.length === 0,
    stray.length || an.unknownPrograms.length ? `stray debits: ${stray.join(",") || "none"}; unknown programs: ${an.unknownPrograms.join(",") || "none"}` : "no other account debited, only expected programs",
  );

  // 7. Agent cost.
  const spent = lamportsOf(i.pre, i.agent) - lamportsOf(i.post, i.agent);
  const cap = BigInt(LIMITS.maxAgentCostLamports) + (i.destAtaCreated ? BigInt(LIMITS.newTokenAccountRentLamports) : 0n);
  add("agent_cost", spent <= cap, `agent paid ${spent} lamports, limit ${cap}`);

  return out;
}

const ownerOwned = (i: CheckInput, account: string): boolean => {
  if (account === i.ownerSrcAta || account === i.ownerDestAta) return true;
  const s = i.pre.get(account) ?? i.post.get(account);
  return s?.token?.owner === i.owner;
};

export const allPass = (r: CheckResult[]): boolean => r.every((c) => c.pass);
export const firstFailure = (r: CheckResult[]): string | null => r.find((c) => !c.pass)?.name ?? null;
