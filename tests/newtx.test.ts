import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Connection } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { scanGrants } from "../agent/grants.js";
import { newGrants } from "../agent/listen.js";
import { readNewTx, signaturesSince } from "../agent/newtx.js";

const AGENT = "Dq5ZA5gC12ZCsgkw7xm1SDkAoyM9jYi3tpq1sbrtmZmm";
const now = Math.floor(Date.now() / 1000);
/** A chain whose newest signature is s<count>; `read` answers for one signature. */
function chain(count: number, read: (sig: string) => unknown, blockTime = now) {
  const asked: string[] = [];
  const all = Array.from({ length: count }, (_, i) => `s${count - i}`);
  const c = {
    getSignaturesForAddress: async (_: unknown, o: { until?: string; before?: string; limit: number }) => {
      const from = o.before ? all.indexOf(o.before) + 1 : 0;
      const to = o.until ? all.indexOf(o.until) : all.length;
      return all.slice(from, Math.min(to, from + o.limit)).map((signature) => ({ signature, err: null, memo: "[9] harvo grant x", blockTime }));
    },
    getParsedTransaction: async (s: string) => { asked.push(s); return read(s); },
  } as unknown as Connection;
  return { c, asked };
}
const newer = () => { throw Object.assign(new Error("failed to get transaction: Transaction version (2) is not supported by the requesting client."), { code: -32015 }); };
const plain = { meta: { err: null }, transaction: { message: { accountKeys: [{ pubkey: { toBase58: () => "O" } }], instructions: [] } } };

describe("reading what is new on the agent's address", () => {
  it("reads every page, oldest first", async () => {
    const got = await signaturesSince(chain(2500, () => plain).c, AGENT, "s1");
    expect([got.length, got[0]!.signature, got.at(-1)!.signature]).toEqual([2499, "s2", "s2500"]);
  });
  it("passes over a kind of transaction it cannot read, but not over a network error", async () => {
    expect(await readNewTx(chain(1, newer).c, { signature: "s1", blockTime: now })).toBeNull();
    await expect(readNewTx(chain(1, () => { throw new Error("429"); }).c, { signature: "s1", blockTime: now })).rejects.toThrow("429");
  });
  it("waits for one that is not readable yet, for ten minutes at most", async () => {
    expect(await readNewTx(chain(1, () => null).c, { signature: "s1", blockTime: now })).toBe("later");
    expect(await readNewTx(chain(1, () => null).c, { signature: "s1", blockTime: now - 700 })).toBeNull();
  });
  it("a stranger's newer transaction stops neither the scan nor the listener", async () => {
    const root = mkdtempSync(join(tmpdir(), "scan-"));
    const { c, asked } = chain(3, (s) => (s === "s2" ? newer() : plain));
    await scanGrants(c, root);
    expect(asked).toEqual(["s1", "s2", "s3"]);
    expect(JSON.parse(readFileSync(join(root, "state", "grant-scan.json"), "utf8"))).toEqual({ lastSignature: "s3" });
    expect(await newGrants(chain(3, (s) => (s === "s2" ? newer() : plain)).c, "s1")).toEqual({ grants: [], last: "s3" });
  });
  it("a scan that meets an unreadable one starts there next time", async () => {
    const root = mkdtempSync(join(tmpdir(), "scan-"));
    await scanGrants(chain(3, (s) => (s === "s2" ? null : plain)).c, root);
    expect(JSON.parse(readFileSync(join(root, "state", "grant-scan.json"), "utf8"))).toEqual({ lastSignature: "s1" });
    expect((await newGrants(chain(3, (s) => (s === "s3" ? null : plain)).c, "s1")).last).toBe("s2");
  });
});
