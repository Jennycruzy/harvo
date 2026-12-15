import { describe, expect, it } from "vitest";
import { counters, harvestCounts, receiptOf, receiptsOf, receiptSigs, repairsIn, testNote } from "../agent/receipts.js";
import type { RunFile } from "../agent/record.js";

const f = (n: number, hash: string, memoSig: string | null, memoRepairs?: Array<{ n: number; hash: string; sig: string }>) => ({ n, hash, memoSig, memoRepairs }) as unknown as RunFile;
const runs = [f(9, "h9", "own9"), f(10, "h10", null), f(11, "h11", "own11", [{ n: 9, hash: "h9", sig: "fix9" }, { n: 10, hash: "h10", sig: "fix10" }])];

describe("receipts", () => {
  it("a memo the chain has is the run's own receipt", () => {
    const r = receiptOf(runs[2]!, repairsIn(runs), { own11: "landed" });
    expect(r).toEqual({ kind: "own", sig: "own11" });
  });
  it("a memo that is not on chain is replaced by the repair, which names the run that posted it", () => {
    const r = receiptsOf(runs, { own9: "missing", fix9: "landed", fix10: "landed", own11: "landed" });
    expect(r.get(9)).toEqual({ kind: "repair", sig: "fix9", by: 11 });
    expect(r.get(10)).toEqual({ kind: "repair", sig: "fix10", by: 11 });
  });
  it("a run with no memo and no repair has no receipt, and a repair with another hash does not count", () => {
    expect(receiptOf(f(5, "h5", null), repairsIn(runs), {}).kind).toBe("none");
    expect(receiptOf(f(9, "different", "own9"), repairsIn(runs), { own9: "missing" }).kind).toBe("none");
  });
  it("counts every run as anchored when repairs cover the two that did not land", () => {
    const r = receiptsOf(runs, { own9: "missing", fix9: "landed", fix10: "landed", own11: "landed" });
    expect([...r.values()].filter((x) => x.kind !== "none")).toHaveLength(3);
  });
  it("asks the chain about every memo and repair once", () => {
    expect(receiptSigs(runs).sort()).toEqual(["fix10", "fix9", "own11", "own9"]);
  });
  it("an unanswered chain keeps the recorded memo", () => {
    expect(receiptOf(runs[0]!, repairsIn(runs), { own9: "unknown" }).kind).toBe("own");
  });
});

describe("harvest counts", () => {
  it("counts loss-booking harvests apart from the setup-day test", () => {
    const c = harvestCounts([{ harvested: 1, lossUsd: 0 }, { harvested: 0, lossUsd: 0 }, { harvested: 1, lossUsd: 5.53 }]);
    expect(c).toEqual({ real: 1, tests: 1 });
    expect(testNote(c.tests)).toBe("plus 1 setup-day test");
    expect(testNote(0)).toBeNull();
  });
  it("uses the recorded test count when the entry has one", () => {
    expect(harvestCounts([{ harvested: 2, lossUsd: 3, tests: 1 }])).toEqual({ real: 1, tests: 1 });
  });
});

describe("counters from one snapshot", () => {
  const entry = (n: number) => ({ n, harvested: 0, lossUsd: 0 });
  const run = (n: number) => ({ n, hash: "h", memoSig: `s${n}`, owners: [] }) as unknown as RunFile;
  it("never counts more receipts than runs, even when the index is longer than the files read", () => {
    const runs = [run(1), run(2)];
    const receipts = receiptsOf(runs);
    const c = counters([entry(1), entry(2), entry(3)], runs, receipts);
    expect(c.runs).toBe(2);
    expect(c.anchored).toBeLessThanOrEqual(c.runs);
    expect(c.anchored).toBe(2);
  });
  it("ignores receipts of runs that are not in the snapshot", () => {
    const runs = [run(1)];
    const receipts = receiptsOf([run(1), run(2)]);
    expect(counters([entry(1)], runs, receipts)).toMatchObject({ runs: 1, anchored: 1 });
  });
});
