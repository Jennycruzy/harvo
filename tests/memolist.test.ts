import type { Connection } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { MemoList } from "../agent/memolist.js";

const AGENT = "Dq5ZA5gC12ZCsgkw7xm1SDkAoyM9jYi3tpq1sbrtmZmm";
function chain(count: number) {
  const state = { count, calls: 0, failAt: 0 };
  const c = {
    getSignaturesForAddress: async (_: unknown, o: { until?: string; before?: string; limit: number }) => {
      if (++state.calls === state.failAt) throw new Error("429");
      const all = Array.from({ length: state.count }, (_, i) => `s${state.count - i}`);
      const from = o.before ? all.indexOf(o.before) + 1 : 0;
      const to = o.until ? all.indexOf(o.until) : all.length;
      return all.slice(from, Math.min(to, from + o.limit)).map((signature) => ({ signature, err: signature === "s7" ? "x" : null, memo: `[9] harvo run ${signature}` }));
    },
  } as unknown as Connection;
  return { c, state };
}

describe("the list of memos", () => {
  it("reads a long record in a few requests, shared by everyone who asks at once", async () => {
    const { c, state } = chain(2500);
    const list = new MemoList(AGENT);
    const got = await Promise.all(["s1", "s1200", "s2500"].map((s) => list.memoOf(c, s)));
    expect(got).toEqual(["[9] harvo run s1", "[9] harvo run s1200", "[9] harvo run s2500"]);
    expect(state.calls).toBe(3);
  });
  it("reads only what is new, and not more often than allowed", async () => {
    const { c, state } = chain(1500);
    const list = new MemoList(AGENT);
    const t = Date.now();
    await list.memoOf(c, "s1", t);
    state.count = 1501;
    expect(await list.memoOf(c, "s1501", t + 1000)).toBeUndefined();
    expect(await list.memoOf(c, "s1501", t + 30_000)).toBe("[9] harvo run s1501");
    expect(state.calls).toBe(3);
  });
  it("gives nothing for a failed transaction", async () => {
    expect(await new MemoList(AGENT).memoOf(chain(10).c, "s7")).toBeUndefined();
  });
  it("leaves no gap when a page fails", async () => {
    const { c, state } = chain(2500);
    state.failAt = 2;
    const list = new MemoList(AGENT);
    await expect(list.memoOf(c, "s1")).rejects.toThrow("429");
    expect(await list.memoOf(c, "s1")).toBe("[9] harvo run s1");
  });
});
