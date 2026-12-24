import { describe, expect, it } from "vitest";
import { blocksOf, dayLineText, isQuiet, listBlocks, quietLine } from "../agent/runlines.js";
import type { RunFile } from "../agent/record.js";

const run = (n: number, slot: string, codes: string[], extra: object = {}): RunFile =>
  ({ n, slot, mode: "live", hash: "h", prevHash: "p", memoSig: "m", owners: [{ owner: "O", settingsHash: "s", coins: codes.map((code, i) => ({ mint: `M${i}`, symbol: `C${i}`, code, sentence: "", numbers: {}, cg: [] })) }], ...extra }) as unknown as RunFile;

describe("isQuiet", () => {
  it("is true when every coin had nothing to do", () => {
    expect(isQuiet(run(1, "2026-12-14T10:00:00Z", ["NOTHING_TO_DO", "NOTHING_TO_DO"]))).toBe(true);
  });
  it("is true when a coin was held back for a plain reason and nothing was sent", () => {
    expect(isQuiet(run(1, "2026-12-14T10:00:00Z", ["NOTHING_TO_DO", "BELOW_MIN_LOSS"]))).toBe(true);
  });
  it.each(["HARVESTED", "PENDING", "FAILED_RPC", "DROPPED", "SIM_FAILED:return", "REBOUGHT", "REBUY_SCHEDULED", "REVOKED"])("is false for %s", (code) => {
    expect(isQuiet(run(1, "2026-12-14T10:00:00Z", [code]))).toBe(false);
  });
  it("is false for a missed slot, a run with a note, and a run with no coins", () => {
    expect(isQuiet(run(1, "2026-12-14T10:00:00Z", ["NOTHING_TO_DO"], { alerts: ["MISSED"] }))).toBe(false);
    expect(isQuiet(run(1, "2026-12-14T10:00:00Z", ["NOTHING_TO_DO"], { note: { text: "x", source: "template" } }))).toBe(false);
    expect(isQuiet(run(1, "2026-12-14T10:00:00Z", []))).toBe(false);
  });
});

describe("quietLine", () => {
  it("counts the coins", () => {
    expect(quietLine(run(1, "2026-12-14T10:00:00Z", ["NOTHING_TO_DO", "NOTHING_TO_DO", "NOTHING_TO_DO", "NOTHING_TO_DO"]))).toBe("checked 4 coins, nothing to do");
    expect(quietLine(run(1, "2026-12-14T10:00:00Z", ["NOTHING_TO_DO"]))).toBe("checked 1 coin, nothing to do");
    expect(quietLine(run(1, "2026-12-14T10:00:00Z", ["BELOW_MIN_LOSS"]))).toBe("checked 1 coin, nothing sent");
  });
});

describe("blocksOf", () => {
  const q = (n: number, slot: string) => run(n, slot, ["NOTHING_TO_DO"]);
  it("keeps harvests as cards and joins the quiet runs between them", () => {
    const list = [q(5, "2026-12-14T20:00:00Z"), q(4, "2026-12-14T19:30:00Z"), run(3, "2026-12-14T19:00:00Z", ["HARVESTED"]), q(2, "2026-12-14T18:30:00Z"), q(1, "2026-12-14T18:00:00Z")];
    expect(blocksOf(list).map((b) => (b.kind === "run" ? `run ${b.run.n}` : `quiet ${b.runs.map((r) => r.n).join(",")}`))).toEqual(["quiet 5,4", "run 3", "quiet 2,1"]);
  });
  it("starts a new group at each UTC day", () => {
    const b = blocksOf([q(3, "2026-12-14T00:30:00Z"), q(2, "2026-12-13T23:30:00Z"), q(1, "2026-12-13T23:00:00Z")]);
    expect(b.map((x) => (x.kind === "quiet" ? [x.day, x.runs.length] : null))).toEqual([["2026-12-14", 1], ["2026-12-13", 2]]);
  });
  it("keeps a card only for the newest daily note; an older note that sent nothing folds into its day", () => {
    const note = { note: { text: "x", source: "template" } };
    const list = [q(6, "2026-12-15T09:30:00Z"), run(5, "2026-12-15T09:00:00Z", ["NOTHING_TO_DO"], note), q(4, "2026-12-14T09:30:00Z"), run(3, "2026-12-14T09:00:00Z", ["NOTHING_TO_DO"], note), run(2, "2026-12-13T09:00:00Z", ["HARVESTED"], note)];
    expect(blocksOf(list).map((b) => (b.kind === "run" ? `run ${b.run.n}` : `quiet ${b.runs.map((r) => r.n).join(",")}`))).toEqual(["quiet 6", "run 5", "quiet 4,3", "run 2"]);
  });
});

describe("quietWord", () => {
  it("says nothing sent as soon as one coin was held back for another reason", async () => {
    const { quietWord } = await import("../agent/runlines.js");
    expect(quietWord([run(1, "2026-12-14T10:00:00Z", ["NOTHING_TO_DO"]), run(2, "2026-12-14T10:30:00Z", ["NOTHING_TO_DO"])])).toBe("nothing to do");
    expect(quietWord([run(1, "2026-12-14T10:00:00Z", ["NOTHING_TO_DO"]), run(2, "2026-12-14T10:30:00Z", ["ALREADY_TODAY"])])).toBe("nothing sent");
  });
});

describe("listBlocks", () => {
  const quietDay = (day: string, count: number, start: number) => Array.from({ length: count }, (_, i) => run(start - i, `${day}T${String(23 - i).padStart(2, "0")}:00:00Z`, ["NOTHING_TO_DO"]));
  const base = [...quietDay("2026-12-15", 3, 200), ...quietDay("2026-12-14", 3, 190)];

  it("keeps today and yesterday in full and folds older days to one line each", () => {
    const runs = [...base, ...quietDay("2026-12-13", 40, 180), ...quietDay("2026-12-12", 40, 130)];
    const out = listBlocks(runs);
    expect(out.map((b) => b.kind)).toEqual(["quiet", "quiet", "day", "day"]);
    expect(out.filter((b) => b.kind === "day").map((b) => dayLineText(b as never))).toEqual(["13 Dec: 40 checks, 0 harvests", "12 Dec: 40 checks, 0 harvests"]);
  });
  it("keeps a harvest card after the line for its day", () => {
    const harvest = run(150, "2026-12-12T09:00:00Z", ["HARVESTED"]);
    const out = listBlocks([...base, ...quietDay("2026-12-13", 2, 180), harvest, ...quietDay("2026-12-12", 2, 140)]);
    expect(out.map((b) => b.kind)).toEqual(["quiet", "quiet", "day", "day", "run"]);
    expect(dayLineText(out[3] as never)).toBe("12 Dec: 3 checks, 1 harvest");
  });
  it("adds only a line per extra quiet day, however many checks they hold", () => {
    const before = listBlocks([...base, ...quietDay("2026-12-13", 48, 180)]);
    const more = listBlocks([...base, ...quietDay("2026-12-13", 48, 180), ...quietDay("2026-12-12", 48, 130), ...quietDay("2026-12-11", 48, 80), ...quietDay("2026-12-10", 48, 30)]);
    expect(more.length - before.length).toBe(3);
    expect(more.every((b) => b.kind !== "run")).toBe(true);
  });
});

describe("a stopped permission", () => {
  const day = (n: number, codes: string[]) => run(n, `2026-12-24T${String(n).padStart(2, "0")}:00:00Z`, codes);
  it("gets one card when it happens, and later runs that only repeat it fold away", () => {
    const b = blocksOf([day(5, ["REVOKED", "NOTHING_TO_DO"]), day(4, ["REVOKED", "NOTHING_TO_DO"]), day(3, ["REVOKED", "NOTHING_TO_DO"]), day(2, ["NOTHING_TO_DO", "NOTHING_TO_DO"])]);
    expect(b.map((x) => (x.kind === "run" ? `card ${x.run.n}` : `quiet ${x.runs.map((r) => r.n).join()}`))).toEqual(["quiet 5,4", "card 3", "quiet 2"]);
  });
  it("still shows a second coin that stops later", () => {
    const b = blocksOf([day(3, ["REVOKED", "REVOKED"]), day(2, ["REVOKED", "NOTHING_TO_DO"]), day(1, ["REVOKED", "NOTHING_TO_DO"])]);
    expect(b[0]).toMatchObject({ kind: "run", run: { n: 3 } });
  });
  it("leaves the recorded outcome as it was", () => {
    const b = blocksOf([day(3, ["REVOKED"]), day(2, ["REVOKED"])]);
    expect(b[0]).toMatchObject({ kind: "quiet" });
    expect(b[0]!.kind === "quiet" && b[0]!.runs[0]!.owners[0]!.coins[0]!.code).toBe("REVOKED");
  });
});
