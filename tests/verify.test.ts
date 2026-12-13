import { mkdtempSync, rmSync } from "node:fs";
import { setVerifyPause } from "../agent/verify.js";
setVerifyPause(0);
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordRun } from "../agent/record.js";
import { verifyMemos } from "../agent/verify.js";

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), "harvo-v-")); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

const body = (slot: string) => ({ slot, version: "t", mode: "live" as const, owners: [], durationMs: 1 });
const chainWith = (logs: (sig: string) => string[] | null) =>
  ({ getParsedTransaction: async (sig: string) => (logs(sig) ? { meta: { err: null, logMessages: logs(sig) } } : null) }) as never;

describe("verifyMemos", () => {
  it("accepts a memo that carries the run's hash", async () => {
    const f = await recordRun(root, body("2026-12-14T10:00:00Z"), async () => "SIG1");
    expect(await verifyMemos(chainWith(() => [`Program log: Memo (len 80): "harvo run 1 ${f.hash}"`]), root)).toEqual([]);
  });

  it("flags a memo with a different hash, a missing memo and an unknown transaction", async () => {
    await recordRun(root, body("2026-12-14T10:00:00Z"), async () => "SIG1");
    await recordRun(root, body("2026-12-14T10:30:00Z"));
    await recordRun(root, body("2026-12-14T11:00:00Z"), async () => "SIG3");
    const problems = await verifyMemos(chainWith((sig) => (sig === "SIG1" ? ['Program log: Memo (len 9): "something"'] : null)), root);
    expect(problems.map((p) => [p.n, p.problem.split(" ")[0]])).toEqual([[1, "no"], [2, "no"], [3, "no"]]);
  });
});
