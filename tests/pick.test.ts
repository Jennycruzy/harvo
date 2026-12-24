import { describe, expect, it } from "vitest";
import { entryMatches, listEntries, snapshotEntries } from "../agent/pick.js";
import { counters, receiptsOf } from "../agent/receipts.js";
import { dayLineText, listBlocks } from "../agent/runlines.js";
import type { IndexEntry, RunFile } from "../agent/record.js";

const START = Date.parse("2026-12-13T00:00:00Z");
const HARVESTS = new Set([59, 65, 104]);
/** Three months of half hour runs: early harvests, and run 9's receipt posted again by run 11. */
const index: IndexEntry[] = Array.from({ length: 4300 }, (_, i) => {
  const n = i + 1;
  const h = HARVESTS.has(n);
  return { n, file: `f${n}`, slot: new Date(START + i * 1_800_000).toISOString(), hash: `h${n}`, memoSig: n === 9 ? null : `s${n}`, harvested: h ? 1 : 0, lossUsd: h ? 2 : 0, missed: false, codes: { [h ? "HARVESTED" : "NOTHING_TO_DO"]: 1 } };
});
const file = (e: IndexEntry): RunFile => ({ n: e.n, slot: e.slot, hash: e.hash, memoSig: e.memoSig, mode: "live", owners: [{ owner: "O", settingsHash: "s", coins: [{ mint: "M", symbol: "C", code: e.harvested ? "HARVESTED" : "NOTHING_TO_DO", sentence: "", numbers: {}, cg: [] }] }], ...(e.n === 11 ? { memoRepairs: [{ n: 9, hash: "h9", sig: "fix" }] } : {}) }) as unknown as RunFile;

describe("a record thousands of runs long", () => {
  it("keeps every harvest and receipt in the counters while reading few files", () => {
    const some = snapshotEntries(index, 300);
    expect(some.length).toBeLessThan(330);
    const runs = some.map(file);
    expect(counters(index, runs, receiptsOf(runs))).toEqual({ runs: 4300, anchored: 4300, harvests: 3, tests: 0 });
  });
  it("lists every older harvest and counts each older day in full", () => {
    const newestFirst = [...index].reverse();
    const read = listEntries(newestFirst);
    expect(read.length).toBeLessThan(2 * 48 + 1 + 3 + 1);
    const blocks = listBlocks(read.map(file), 2, newestFirst);
    expect(blocks.flatMap((b) => (b.kind === "run" ? [b.run.n] : []))).toEqual([104, 65, 59]);
    const first = blocks.filter((b) => b.kind === "day").at(-1)!;
    expect(dayLineText(first as never)).toBe("13 Dec: 48 checks, 0 harvests");
    expect(blocks.filter((b) => b.kind === "day").reduce((s, b) => s + (b as { checks: number }).checks, 0)).toBe(4300 - index.filter((e) => e.slot >= read.at(-5)!.slot && e.slot.slice(0, 10) >= newestFirst.find((x) => x.slot.slice(0, 10) !== newestFirst[0]!.slot.slice(0, 10))!.slot.slice(0, 10)).length);
  });
  it("sorts runs under each filter from the index", () => {
    const e = (codes: Record<string, number>, missed = false) => ({ ...index[0]!, codes, missed });
    expect(["harvested", "skipped", "failed", "missed", "all"].map((f) => entryMatches(e({ HARVESTED: 1, REVOKED: 1 }), f))).toEqual([true, false, false, false, true]);
    expect(["harvested", "skipped", "failed", "missed"].map((f) => entryMatches(e({ SIM_FAILED: 1 }), f))).toEqual([false, true, true, false]);
    expect(["skipped", "failed", "missed"].map((f) => entryMatches(e({}, true), f))).toEqual([false, false, true]);
  });
});
