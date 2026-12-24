import { describe, expect, it } from "vitest";
import { allPass, firstFailure, runChecks, type AnalyzedIx, type CheckInput, type StateMap } from "../agent/checks.js";
import { minimumReturn } from "../agent/build.js";
import { ATA_PROGRAM, JUPITER_PROGRAM, MEMO_PROGRAM, SYSTEM_PROGRAM, TOKEN_PROGRAM } from "../agent/constants.js";

const OWNER = "Owner";
const AGENT = "Agent";
const SRC = "OwnerCoinAta";
const DEST = "OwnerDestAta";
const AGENT_COIN = "AgentCoinAta";
const AGENT_WSOL = "AgentWsolAta";
const AMT = 1_000_000n;

function u64(n: bigint): Uint8Array {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
}
const transferChecked = (src: string, dst: string, authority: string, amount: bigint): AnalyzedIx => ({
  programId: TOKEN_PROGRAM,
  keys: [src, "Mint", dst, authority].map((p) => ({ pubkey: p, isSigner: p === authority, isWritable: p !== "Mint" })),
  data: Buffer.concat([Buffer.from([12]), u64(amount), Buffer.from([6])]),
});
const close = (account: string, dest: string, auth: string): AnalyzedIx => ({
  programId: TOKEN_PROGRAM,
  keys: [account, dest, auth].map((p) => ({ pubkey: p, isSigner: false, isWritable: true })),
  data: Buffer.from([9]),
});
const jup: AnalyzedIx = { programId: JUPITER_PROGRAM, keys: [], data: Buffer.from([1]) };
const memo: AnalyzedIx = { programId: MEMO_PROGRAM.toBase58(), keys: [], data: Buffer.from("x") };
const ataIx: AnalyzedIx = { programId: ATA_PROGRAM, keys: [], data: Buffer.from([1]) };

const tok = (owner: string, amount: bigint) => ({ lamports: 2_039_280n, program: TOKEN_PROGRAM, token: { owner, mint: "Mint", amount } });
const sys = (lamports: bigint) => ({ lamports, program: SYSTEM_PROGRAM });

function good(): CheckInput {
  const pre: StateMap = new Map([
    [OWNER, sys(5_000_000_000n)],
    [AGENT, sys(100_000_000n)],
    [SRC, tok(OWNER, 10_000_000n)],
    [DEST, tok(OWNER, 10_000_000n)],
    [AGENT_COIN, null],
    [AGENT_WSOL, null],
  ]);
  const post: StateMap = new Map([
    [OWNER, sys(5_000_000_000n)],
    [AGENT, sys(99_235_525n)],
    [SRC, tok(OWNER, 10_000_000n - AMT + 999_000n)],
    [DEST, tok(OWNER, 10_000_000n)],
    [AGENT_COIN, sys(0n)],
    [AGENT_WSOL, tok(AGENT, 0n)],
  ]);
  return {
    simErr: null,
    pre,
    post,
    ixs: [ataIx, transferChecked(SRC, AGENT_COIN, AGENT, AMT), jup, jup, close(AGENT_COIN, AGENT, AGENT), memo],
    signers: [AGENT],
    owner: OWNER,
    agent: AGENT,
    ownerSrcAta: SRC,
    ownerDestAta: DEST,
    agentCoinAta: AGENT_COIN,
    agentWsolAta: AGENT_WSOL,
    amountRaw: AMT,
    pack: "same",
    soldValueUsd: 10,
    receivedValueUsd: null,
    withApprove: false,
    destAtaCreated: false,
  };
}

const failing = (i: CheckInput) => runChecks(i).filter((c) => !c.pass).map((c) => c.name);

describe("runChecks", () => {
  it("passes a clean harvest", () => {
    const r = runChecks(good());
    expect(allPass(r)).toBe(true);
    expect(firstFailure(r)).toBeNull();
    expect(r).toHaveLength(7);
  });

  it("fails when the simulation errors", () => {
    expect(failing({ ...good(), simErr: { InstructionError: [4, { Custom: 4 }] } })).toContain("simulation");
  });

  it("fails when less than 99% comes back", () => {
    const i = good();
    i.post.set(SRC, tok(OWNER, 10_000_000n - AMT + 980_000n));
    expect(failing(i)).toEqual(["return"]);
  });

  it("accepts exactly 99% back", () => {
    const i = good();
    i.post.set(SRC, tok(OWNER, 10_000_000n - AMT + 990_000n));
    expect(failing(i)).toEqual([]);
  });

  it("checks value for a twin or 31-day pack instead of units", () => {
    const i = { ...good(), pack: "twin" as const, soldValueUsd: 10, receivedValueUsd: 9.95 };
    expect(failing(i)).not.toContain("return");
    expect(failing({ ...i, receivedValueUsd: 9.8 })).toContain("return");
    expect(failing({ ...i, receivedValueUsd: null })).toContain("return");
  });

  it("fails when the owner SOL changes", () => {
    const i = good();
    i.post.set(OWNER, sys(4_999_999_000n));
    expect(failing(i)).toContain("owner_sol");
  });

  it("fails when the agent keeps wSOL or leaves the coin account open", () => {
    const a = good();
    a.post.set(AGENT_WSOL, tok(AGENT, 5n));
    expect(failing(a)).toContain("agent_clean");
    const b = good();
    b.post.set(AGENT_COIN, tok(AGENT, 0n));
    expect(failing(b)).toContain("agent_clean");
  });

  it("fails a hostile transaction with an extra transfer out of the owner account", () => {
    const i = good();
    i.ixs.splice(2, 0, transferChecked(SRC, "Attacker", AGENT, 5n));
    expect(failing(i)).toContain("owner_outflow");
  });

  it("fails a transfer from a different owner token account", () => {
    const i = good();
    i.pre.set("OtherOwnerAta", tok(OWNER, 99n));
    i.post.set("OtherOwnerAta", tok(OWNER, 0n));
    i.ixs.push(transferChecked("OtherOwnerAta", "Attacker", AGENT, 99n));
    expect(failing(i)).toContain("owner_outflow");
  });

  it("fails when the transferred amount is not the planned amount", () => {
    const i = good();
    i.ixs[1] = transferChecked(SRC, AGENT_COIN, AGENT, AMT + 1n);
    expect(failing(i)).toContain("owner_outflow");
  });

  it("fails when another token account of the owner is drained", () => {
    const i = good();
    i.pre.set("OwnerOther", tok(OWNER, 500n));
    i.post.set("OwnerOther", tok(OWNER, 0n));
    expect(failing(i)).toContain("no_other_debit");
  });

  it("fails when some other wallet loses SOL", () => {
    const i = good();
    i.pre.set("Bystander", sys(1_000n));
    i.post.set("Bystander", sys(0n));
    expect(failing(i)).toContain("no_other_debit");
  });

  it("fails when a program outside the allowed set appears", () => {
    const i = good();
    i.ixs.push({ programId: "Evil1111111111111111111111111111111111111", keys: [], data: Buffer.from([0]) });
    expect(failing(i)).toContain("no_other_debit");
  });

  it("fails when the owner signs without the permission being part of the plan", () => {
    expect(failing({ ...good(), signers: [AGENT, OWNER] })).toContain("owner_outflow");
  });

  it("fails on an unexpected token instruction such as set-authority", () => {
    const i = good();
    i.ixs.push({ programId: TOKEN_PROGRAM, keys: [{ pubkey: SRC, isSigner: false, isWritable: true }], data: Buffer.from([6]) });
    expect(failing(i)).toContain("owner_outflow");
  });

  it("fails when the agent pays too much, and allows rent for a new destination account", () => {
    const i = good();
    i.post.set(AGENT, sys(97_000_000n));
    expect(failing(i)).not.toContain("agent_cost"); // exactly the limit, 0.003 SOL
    i.post.set(AGENT, sys(96_999_999n));
    expect(failing(i)).toContain("agent_cost");
    expect(failing({ ...i, destAtaCreated: true })).not.toContain("agent_cost");
  });

  it("accepts the owner permission inside the transaction only when planned", () => {
    const approve: AnalyzedIx = {
      programId: TOKEN_PROGRAM,
      keys: [SRC, "Mint", AGENT, OWNER].map((p) => ({ pubkey: p, isSigner: p === OWNER, isWritable: p === SRC })),
      data: Buffer.concat([Buffer.from([13]), u64(AMT), Buffer.from([6])]),
    };
    const i = good();
    i.ixs.unshift(approve);
    i.signers = [AGENT, OWNER];
    expect(failing(i)).toContain("owner_outflow");
    expect(failing({ ...i, withApprove: true })).toEqual([]);
  });
});

describe("slippage guarantee", () => {
  const quote = (out: number, bps: number) => ({ outAmount: String(out), otherAmountThreshold: String(Math.floor((out * (10_000 - bps)) / 10_000)) }) as never;

  it("two legs at the 50 bps limit still guarantee at least 99% back", () => {
    expect(minimumReturn(quote(1_000_000, 50), quote(1_000_000, 50))).toBeGreaterThanOrEqual(0.99);
  });
  it("shows what the old 100 bps per leg would have allowed", () => {
    expect(minimumReturn(quote(1_000_000, 100), quote(1_000_000, 100))).toBeLessThan(0.99);
  });
  it("a one-leg pack is judged on its single quote", () => {
    expect(minimumReturn(quote(1_000_000, 50), null)).toBeCloseTo(0.995, 6);
  });
});
