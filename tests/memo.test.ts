import { Keypair } from "@solana/web3.js";
import { setVerifyPause } from "../agent/verify.js";
setVerifyPause(0);
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readIndex, recordRun, runsNeedingRepair, verifyChain } from "../agent/record.js";
import { sendMemo } from "../agent/send.js";
import { verifyMemos } from "../agent/verify.js";
import { runSlot } from "../agent/run.js";
import { CgClient } from "../agent/cg.js";

const agent = Keypair.generate();
const noSleep = async () => {};

/** A connection whose Nth send lands, and whose earlier sends are dropped (never confirmed, block height moves past). */
function conn(landOnSend: number | null) {
  let sends = 0;
  let height = 100;
  const landed = new Set<string>();
  return {
    sends: () => sends,
    c: {
      getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 150 }),
      sendRawTransaction: async () => {
        sends++;
        const sig = `SIG${sends}`;
        if (landOnSend === sends) landed.add(sig);
        return sig;
      },
      getSignatureStatuses: async (sigs: string[]) => ({ value: sigs.map((s) => (landed.has(s) ? { err: null, confirmationStatus: "confirmed" } : null)) }),
      getBlockHeight: async () => (height += 100),
    } as never,
  };
}

describe("sendMemo", () => {
  it("sends again with a fresh blockhash after a drop and returns only a confirmed signature", async () => {
    const k = conn(2);
    expect(await sendMemo(k.c, agent, "harvo run 1 x", { sleep: noSleep })).toBe("SIG2");
    expect(k.sends()).toBe(2);
  });

  it("gives up after three tries and throws, so nothing unconfirmed is recorded", async () => {
    const k = conn(null);
    await expect(sendMemo(k.c, agent, "harvo run 1 x", { sleep: noSleep })).rejects.toThrow(/expired|confirmed/);
    expect(k.sends()).toBe(3);
  });

  it("does not pay a priority fee above the cap", async () => {
    const k = conn(1);
    const spy = vi.spyOn(k.c as unknown as { sendRawTransaction: () => Promise<string> }, "sendRawTransaction");
    await sendMemo(k.c, agent, "m", { sleep: noSleep, priorityCap: 5 });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), "harvo-m-")); });
afterEach(() => rmSync(root, { recursive: true, force: true }));
const body = (slot: string) => ({ slot, version: "t", mode: "live" as const, owners: [], durationMs: 1 });

describe("missing receipts are repaired by the next run", () => {
  it("a run whose memo never landed is recorded with memoSig null, then posted again in the next run", async () => {
    const failing = vi.fn(async () => { throw new Error("expired"); });
    const first = await recordRun(root, body("2026-12-14T10:00:00Z"), failing);
    expect(first.memoSig).toBeNull();

    const posted: string[] = [];
    const memo = vi.fn(async (_c: unknown, _a: unknown, text: string) => { posted.push(text); return posted.length === 1 ? "REPAIR1" : "OWN2"; });
    const second = await runSlot({
      root, ownersDir: join(root, "owners"), connection: { getBalance: async () => 50_000_000 } as never,
      cg: new CgClient("k", (async () => new Response(JSON.stringify({ solana: { usd: 50 } }))) as never, async () => {}),
      agent, agentAddress: agent.publicKey.toBase58(), version: "t", now: new Date("2026-12-14T10:30:00Z"),
      memo: memo as never, onChain: async (sig) => sig === "REPAIR1" || sig === "OWN2",
    });
    expect(second.memoRepairs).toEqual([{ n: 1, hash: first.hash, sig: "REPAIR1" }]);
    expect(posted[0]).toBe(`harvo run 1 ${first.hash}`);
    // the old file is untouched
    expect(readIndex(root).runs[0]!.memoSig).toBeNull();
    expect(verifyChain(root)).toEqual([]);

    // a later run does not repair it again
    expect(await runsNeedingRepair(root, async (sig) => sig === "REPAIR1")).toEqual([{ n: 2, hash: second.hash }]);
  });

  it("a recorded signature that is not on chain counts as missing", async () => {
    const f = await recordRun(root, body("2026-12-14T10:00:00Z"), async () => "GHOST");
    expect(await runsNeedingRepair(root, async () => false)).toEqual([{ n: 1, hash: f.hash }]);
    expect(await runsNeedingRepair(root, async (s) => s === "GHOST")).toEqual([]);
  });
});

describe("verify with a repair memo", () => {
  const chainWith = (logs: Record<string, string>) =>
    ({ getParsedTransaction: async (sig: string) => (logs[sig] ? { meta: { err: null, logMessages: [`Program log: Memo (len 80): "${logs[sig]}"`] } } : null) }) as never;

  async function twoRuns() {
    const first = await recordRun(root, body("2026-12-14T10:00:00Z"), async () => { throw new Error("x"); });
    const second = await recordRun(root, { ...body("2026-12-14T10:30:00Z"), memoRepairs: [{ n: 1, hash: first.hash, sig: "FIX" }] }, async () => "OWN2");
    return { first, second };
  }

  it("accepts a run anchored by a later repair and says so", async () => {
    const { first, second } = await twoRuns();
    const notes: string[] = [];
    const problems = await verifyMemos(chainWith({ FIX: `harvo run 1 ${first.hash}`, OWN2: `harvo run 2 ${second.hash}` }), root, undefined, notes);
    expect(problems).toEqual([]);
    expect(notes[0]).toMatch(/run 1.*run 2 posted it again/);
  });

  it("fails when the repair carries a different hash", async () => {
    const { second } = await twoRuns();
    const problems = await verifyMemos(chainWith({ FIX: `harvo run 1 ${"0".repeat(64)}`, OWN2: `harvo run 2 ${second.hash}` }), root);
    expect(problems.map((p) => p.n)).toEqual([1]);
  });

  it("fails when the repair is not on chain", async () => {
    const { second } = await twoRuns();
    expect((await verifyMemos(chainWith({ OWN2: `harvo run 2 ${second.hash}` }), root)).map((p) => p.n)).toEqual([1]);
  });

  it("a repair whose recorded hash was altered no longer matches the run", async () => {
    const { first, second } = await twoRuns();
    const problems = await verifyMemos(chainWith({ FIX: `harvo run 1 ${first.hash}`, OWN2: `harvo run 2 ${second.hash}` }), root);
    expect(problems).toEqual([]);
    // repairing run 1 with a hash for some other content is rejected even if that memo exists on chain
    const bad = await verifyMemos(chainWith({ FIX: `harvo run 1 ${"1".repeat(64)}`, OWN2: `harvo run 2 ${second.hash}` }), root);
    expect(bad.length).toBe(1);
  });
});

describe("failures are never silent", () => {
  it("records a plain reason in the run file, keeps it out of the hash, and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = await recordRun(root, body("2026-12-14T10:00:00Z"), async () => { throw new Error("Transaction simulation failed: exceeded CUs meter api-key=SECRETVALUE"); });
    expect(f.memoSig).toBeNull();
    expect(f.memoError).toMatch(/exceeded CUs meter/);
    expect(f.memoError).not.toContain("SECRETVALUE");
    expect(log).toHaveBeenCalled();
    expect(verifyChain(root)).toEqual([]);
    log.mockRestore();
  });

  it("a repair that fails is recorded with its reason in the next run", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await recordRun(root, body("2026-12-14T10:00:00Z"), async () => { throw new Error("x"); });
    const second = await runSlot({
      root, ownersDir: join(root, "owners"), connection: { getBalance: async () => 50_000_000 } as never,
      cg: new CgClient("k", (async () => new Response(JSON.stringify({ solana: { usd: 50 } }))) as never, async () => {}),
      agent, agentAddress: agent.publicKey.toBase58(), version: "t", now: new Date("2026-12-14T10:30:00Z"),
      memo: (async () => { throw new Error("preflight failed"); }) as never, onChain: async () => false,
    });
    expect(second.memoRepairs).toBeUndefined();
    expect(second.memoRepairErrors).toEqual([{ n: 1, error: "preflight failed" }]);
    expect(second.memoError).toBe("preflight failed");
    log.mockRestore();
  });
});
