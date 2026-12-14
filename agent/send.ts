import { ComputeBudgetProgram, Connection, Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { MEMO_PROGRAM } from "./constants.js";

export interface SendResult {
  signature: string;
  status: "CONFIRMED" | "PENDING";
}

/**
 * Sign and send an already simulated and checked harvest. The caller must have passed every check
 * in the same run; this function does not decide anything.
 */
export async function sendChecked(c: Connection, agent: Keypair, tx: VersionedTransaction, confirmMs = 60_000): Promise<SendResult> {
  tx.sign([agent]);
  const raw = tx.serialize();
  const signature = await c.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 3 });
  const deadline = Date.now() + confirmMs;
  let lastSend = Date.now();
  while (Date.now() < deadline) {
    const st = await c.getSignatureStatuses([signature]);
    const s = st.value[0];
    if (s?.err) throw new Error(`transaction failed on chain: ${JSON.stringify(s.err)}`);
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return { signature, status: "CONFIRMED" };
    // The same signed bytes are sent again every two seconds until they land or the blockhash runs out.
    // Sending them twice can never make two transactions: the network keeps one per signature.
    if (Date.now() - lastSend >= 2000) {
      lastSend = Date.now();
      await c.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => undefined);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { signature, status: "PENDING" };
}

export interface MemoOptions {
  /** Highest priority fee, micro-lamports per compute unit. */
  priorityCap?: number;
  tries?: number;
  confirmMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** A memo with a signer and a 76-byte text uses about 42,000 units, so the limit leaves room. */
export const MEMO_CU_LIMIT = 100_000;

/** The unsigned memo transaction that sendMemo sends. Exported so it can be simulated in tests. */
export function buildMemoTx(payer: PublicKey, text: string, blockhash: string, priorityCap = 50_000, cuLimit = MEMO_CU_LIMIT): VersionedTransaction {
  const ixs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: cuLimit }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: Math.min(priorityCap, 20_000) }),
    new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: payer, isSigner: true, isWritable: false }], data: Buffer.from(text, "utf8") }),
  ];
  return new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
}

/**
 * One Memo from the agent wallet: the on-chain receipt for a run. It carries a small priority fee,
 * waits for confirmation, and sends again with a fresh blockhash when the first one is dropped.
 * Only a confirmed signature is returned; otherwise it throws.
 */
export async function sendMemo(c: Connection, agent: Keypair, text: string, o: MemoOptions = {}): Promise<string> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const tries = o.tries ?? 3;
  let last = "the memo was not confirmed";
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash("confirmed");
      const tx = buildMemoTx(agent.publicKey, text, blockhash, o.priorityCap);
      tx.sign([agent]);
      const signature = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
      const deadline = Date.now() + (o.confirmMs ?? 45_000);
      while (Date.now() < deadline) {
        const s = (await c.getSignatureStatuses([signature])).value[0];
        if (s?.err) throw new Error(`memo failed on chain: ${JSON.stringify(s.err)}`);
        if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return signature;
        if ((await c.getBlockHeight("confirmed")) > lastValidBlockHeight) break;
        await sleep(1500);
      }
      last = "the memo expired before it was confirmed";
    } catch (e) {
      last = (e as Error).message;
    }
  }
  throw new Error(last);
}

export async function signatureStatus(c: Connection, signature: string): Promise<"CONFIRMED" | "PENDING" | "DROPPED"> {
  const st = await c.getSignatureStatuses([signature], { searchTransactionHistory: true });
  const s = st.value[0];
  if (!s) return "DROPPED";
  if (s.err) return "DROPPED";
  return s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized" ? "CONFIRMED" : "PENDING";
}
