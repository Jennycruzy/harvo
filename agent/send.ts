import { Connection, Keypair, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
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
  const signature = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
  const deadline = Date.now() + confirmMs;
  while (Date.now() < deadline) {
    const st = await c.getSignatureStatuses([signature]);
    const s = st.value[0];
    if (s?.err) throw new Error(`transaction failed on chain: ${JSON.stringify(s.err)}`);
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return { signature, status: "CONFIRMED" };
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { signature, status: "PENDING" };
}

/** One Memo from the agent wallet: the on-chain receipt for a run. */
export async function sendMemo(c: Connection, agent: Keypair, text: string): Promise<string> {
  const ix = new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: agent.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(text, "utf8") });
  const { blockhash } = await c.getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({ payerKey: agent.publicKey, recentBlockhash: blockhash, instructions: [ix] }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  tx.sign([agent]);
  return c.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
}

export async function signatureStatus(c: Connection, signature: string): Promise<"CONFIRMED" | "PENDING" | "DROPPED"> {
  const st = await c.getSignatureStatuses([signature], { searchTransactionHistory: true });
  const s = st.value[0];
  if (!s) return "DROPPED";
  if (s.err) return "DROPPED";
  return s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized" ? "CONFIRMED" : "PENDING";
}
