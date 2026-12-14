import { describe, expect, it } from "vitest";
import { Keypair, TransactionMessage, VersionedTransaction, type Connection } from "@solana/web3.js";
import { sendChecked } from "../agent/send.js";

const agent = Keypair.generate();
const tx = () => new VersionedTransaction(new TransactionMessage({ payerKey: agent.publicKey, recentBlockhash: "11111111111111111111111111111111", instructions: [] }).compileToV0Message());

describe("sendChecked", () => {
  it("sends the same signed bytes again until the transaction lands", async () => {
    const sent: string[] = [];
    let polls = 0;
    const c = {
      sendRawTransaction: async (raw: Uint8Array) => { sent.push(Buffer.from(raw).toString("base64")); return "sig"; },
      getSignatureStatuses: async () => ({ value: [++polls >= 4 ? { err: null, confirmationStatus: "confirmed" } : null] }),
    } as unknown as Connection;
    const r = await sendChecked(c, agent, tx(), 20_000);
    expect(r.status).toBe("CONFIRMED");
    expect(sent.length).toBeGreaterThan(1);
    expect(new Set(sent).size).toBe(1);
  }, 20_000);
  it("reports a transaction that failed on chain", async () => {
    const c = {
      sendRawTransaction: async () => "sig",
      getSignatureStatuses: async () => ({ value: [{ err: { InstructionError: [0, "Custom"] }, confirmationStatus: "confirmed" }] }),
    } as unknown as Connection;
    await expect(sendChecked(c, agent, tx(), 5_000)).rejects.toThrow(/failed on chain/);
  });
});
