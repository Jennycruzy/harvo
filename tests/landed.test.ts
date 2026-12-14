import { describe, expect, it } from "vitest";
import { checkHarvests, DID_NOT_LAND, harvestState, latestLandedHarvest, harvestStates, landingSentence, sigsToCheck } from "../agent/landed.js";
import { exportRows } from "../agent/export.js";
import { summarize, type RunFile } from "../agent/record.js";

const SLOT = "2026-12-14T19:00:02.023Z";
const at = (min: number) => new Date(Date.parse(SLOT) + min * 60_000);
const sent = { code: "PENDING", tx: { signature: "SENT", status: "PENDING" }, numbers: { lossUsd: 5.5 } } as never;
const done = { code: "HARVESTED", tx: { signature: "DONE", status: "CONFIRMED" }, numbers: { lossUsd: 5.5 } } as never;
const run = (coins: unknown[]): RunFile => ({ n: 58, slot: SLOT, mode: "live", owners: [{ owner: "O", settingsHash: "h", coins }], hash: "x", prevHash: "y", memoSig: null }) as unknown as RunFile;
const coin = (c: object) => ({ mint: "M", symbol: "REAL", sentence: "", cg: [], ...c });

describe("harvestState", () => {
  it("waits until the run is older than three minutes", () => {
    expect(harvestState(sent, SLOT, "missing", at(2))).toBe("waiting");
    expect(harvestState(sent, SLOT, "missing", at(4))).toBe("did_not_land");
  });
  it("a sent harvest that is on chain landed, at any age", () => {
    expect(harvestState(sent, SLOT, "landed", at(1))).toBe("landed");
  });
  it("a transaction that failed on chain did not sell anything", () => {
    expect(harvestState(sent, SLOT, "failed", at(10))).toBe("did_not_land");
  });
  it("an unanswered question is never read as did-not-land", () => {
    expect(harvestState(sent, SLOT, "unknown", at(60))).toBe("waiting");
    expect(harvestState(sent, SLOT, undefined, at(60))).toBe("waiting");
  });
  it("a harvest the agent saw confirmed stays landed", () => {
    expect(harvestState(done, SLOT, undefined, at(60))).toBe("landed");
  });
  it("is null for coins with nothing sent, and for a buy back", () => {
    expect(harvestState({ code: "NOTHING_TO_DO", numbers: {} } as never, SLOT, undefined, at(9))).toBeNull();
    expect(harvestState({ code: "PENDING", tx: { signature: "R", status: "PENDING" }, numbers: { rebuyOf: "S" } } as never, SLOT, "missing", at(9))).toBeNull();
  });
});

describe("harvestStates and sigsToCheck", () => {
  const r = run([coin(sent), coin(done)]);
  it("asks the chain only about harvests that were merely sent", () => {
    expect(sigsToCheck([r])).toEqual(["SENT"]);
  });
  it("keys every state by signature", () => {
    expect(harvestStates([r], { SENT: "missing" }, at(5))).toEqual({ SENT: "did_not_land", DONE: "landed" });
  });
});

describe("a harvest that did not land books nothing", () => {
  const r = run([coin(sent)]);
  it("the run summary counts no harvest and no loss", () => {
    const s = summarize(r, "f");
    expect([s.harvested, s.lossUsd]).toEqual([0, 0]);
  });
  it("the CSV has no row for it", () => {
    expect(exportRows([r], "O", {})).toEqual([]);
  });
  it("says it in plain words", () => {
    expect(landingSentence("did_not_land", "waiting")).toBe(DID_NOT_LAND);
    expect(DID_NOT_LAND).toBe("Sent, did not land. Nothing was sold.");
  });
});

describe("checkHarvests", () => {
  const runs = [run([coin(sent), coin(done)])];
  it("says landed or did not land for each harvest signature", () => {
    const out = checkHarvests(runs, { SENT: "missing", DONE: "landed" });
    expect(out.map((h) => [h.signature, h.seen, h.ok])).toEqual([["SENT", "missing", true], ["DONE", "landed", true]]);
    expect(out[0]!.line).toContain("did not land");
    expect(out[1]!.line).toContain("landed on chain");
  });
  it("a confirmed harvest that is not on chain is a problem", () => {
    const [h] = checkHarvests([run([coin(done)])], { DONE: "missing" });
    expect(h!.ok).toBe(false);
  });
  it("an unanswered question is a problem, not a pass", () => {
    expect(checkHarvests(runs, {}).every((h) => !h.ok)).toBe(true);
  });
});

describe("latestLandedHarvest", () => {
  const e = (n: number, harvested: number, lossUsd: number) => ({ n, harvested, lossUsd });
  it("skips the test harvest and the run that did not land", () => {
    expect(latestLandedHarvest([e(1, 1, 0), e(58, 0, 0), e(59, 1, 5.5), e(60, 0, 0)])?.n).toBe(59);
  });
  it("is null when only the test harvest exists", () => {
    expect(latestLandedHarvest([e(1, 1, 0), e(2, 0, 0)])).toBeNull();
  });
});
