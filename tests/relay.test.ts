import { describe, expect, it } from "vitest";
import { createApproveCheckedInstruction } from "@solana/spl-token";
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { checkRelayable } from "../web/lib/relay.js";
import { AGENT_ADDRESS, MEMO_PROGRAM } from "../agent/constants.js";

const owner = Keypair.generate().publicKey;
const mint = Keypair.generate().publicKey;
const account = Keypair.generate().publicKey;
const approve = createApproveCheckedInstruction(account, mint, new PublicKey(AGENT_ADDRESS), owner, 100n, 6);
const memo = new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: owner, isSigner: true, isWritable: false }], data: Buffer.from("harvo grant x") });
const tx = (ixs: TransactionInstruction[]) =>
  new VersionedTransaction(new TransactionMessage({ payerKey: owner, recentBlockhash: "11111111111111111111111111111111", instructions: ixs }).compileToV0Message());

describe("relay check", () => {
  it("accepts the permission Harvo builds", () => {
    expect(checkRelayable(tx([approve, memo]))).toBeNull();
  });
  it("accepts the Lighthouse safety step a wallet adds when it signs", () => {
    const lighthouse = new TransactionInstruction({ programId: new PublicKey("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95"), keys: [{ pubkey: account, isSigner: false, isWritable: false }], data: Buffer.from([1, 2, 3]) });
    expect(checkRelayable(tx([approve, memo, lighthouse]))).toBeNull();
  });
  it("refuses a permission to anyone but the agent", () => {
    const other = createApproveCheckedInstruction(account, mint, Keypair.generate().publicKey, owner, 100n, 6);
    expect(checkRelayable(tx([other, memo]))).toMatch(/not one Harvo builds/);
  });
  it("refuses an unknown program", () => {
    const unknown = new TransactionInstruction({ programId: Keypair.generate().publicKey, keys: [], data: Buffer.from([0]) });
    expect(checkRelayable(tx([approve, unknown]))).toMatch(/not one Harvo builds/);
  });
});
