import { AccountLayout } from "@solana/spl-token";
import { Connection, PublicKey, TransactionMessage, VersionedTransaction, type AccountInfo } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "./constants.js";
import type { AccountState, AnalyzedIx, StateMap } from "./checks.js";
import type { HarvestBuild } from "./build.js";

export interface SimOutcome {
  err: unknown;
  unitsConsumed: number;
  logs: string[];
  pre: StateMap;
  post: StateMap;
  ixs: AnalyzedIx[];
  signers: string[];
  writable: string[];
}

function toState(info: AccountInfo<Buffer> | null): AccountState | null {
  if (!info) return null;
  const program = info.owner.toBase58();
  const state: AccountState = { lamports: BigInt(info.lamports), program };
  if ((program === TOKEN_PROGRAM || program === TOKEN_2022_PROGRAM) && info.data.length >= AccountLayout.span) {
    const t = AccountLayout.decode(info.data.subarray(0, AccountLayout.span));
    state.token = { owner: t.owner.toBase58(), mint: t.mint.toBase58(), amount: t.amount };
  }
  return state;
}

export function analyzeTx(build: Pick<HarvestBuild, "tx" | "tables">): { ixs: AnalyzedIx[]; signers: string[]; writable: string[] } {
  const msg = TransactionMessage.decompile(build.tx.message, { addressLookupTableAccounts: build.tables });
  const ixs: AnalyzedIx[] = msg.instructions.map((ix) => ({
    programId: ix.programId.toBase58(),
    keys: ix.keys.map((k) => ({ pubkey: k.pubkey.toBase58(), isSigner: k.isSigner, isWritable: k.isWritable })),
    data: ix.data,
  }));
  const signers = new Set<string>([msg.payerKey.toBase58()]);
  const writable = new Set<string>([msg.payerKey.toBase58()]);
  for (const ix of ixs) for (const k of ix.keys) {
    if (k.isSigner) signers.add(k.pubkey);
    if (k.isWritable) writable.add(k.pubkey);
  }
  return { ixs, signers: [...signers], writable: [...writable] };
}

/**
 * Simulate on mainnet without signatures. Reads the accounts the checks care about before,
 * and asks the node for their state after.
 */
export async function simulate(c: Connection, build: HarvestBuild, extra: string[]): Promise<SimOutcome> {
  const { ixs, signers, writable } = analyzeTx(build);
  const watch = [...new Set([...extra, ...writable])];
  const keys = watch.map((k) => new PublicKey(k));
  const pre: StateMap = new Map();
  for (let i = 0; i < keys.length; i += 100) {
    const infos = await c.getMultipleAccountsInfo(keys.slice(i, i + 100), "confirmed");
    infos.forEach((info, j) => pre.set(watch[i + j]!, toState(info)));
  }
  const res = await c.simulateTransaction(build.tx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed",
    accounts: { encoding: "base64", addresses: watch },
  });
  const post: StateMap = new Map();
  const accts = res.value.accounts ?? [];
  watch.forEach((k, idx) => {
    const a = accts[idx];
    if (!a) {
      post.set(k, null);
      return;
    }
    const data = Buffer.from(a.data[0] ?? "", "base64");
    post.set(k, toState({ lamports: a.lamports, owner: new PublicKey(a.owner), data, executable: a.executable, rentEpoch: 0 } as AccountInfo<Buffer>));
  });
  return { err: res.value.err, unitsConsumed: res.value.unitsConsumed ?? 0, logs: res.value.logs ?? [], pre, post, ixs, signers, writable };
}

export type { VersionedTransaction };
