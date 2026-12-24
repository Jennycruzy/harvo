import { describe, expect, it } from "vitest";
import { cardLine, cardPost, harvestCards, parseCardId } from "../agent/card.js";
import { DEMO_WALLET, HOLDER_WALLET } from "../agent/wallets.js";
import type { RunFile } from "../agent/record.js";

const coin = (over: Record<string, unknown> = {}, numbers: Record<string, unknown> = {}) => ({ mint: "M", symbol: "WIF", code: "HARVESTED", sentence: "", cg: [], tx: { signature: "S1", status: "CONFIRMED" }, quote: { costPct: 0.5 }, before: { ownerUnits: "100000000" }, after: { ownerUnits: "99500000" }, numbers: { units: 100, amountRaw: "100000000", lossUsd: 5.528802, lossPct: 98.76, ...numbers }, ...over });
const run = (coins: unknown[], owner = HOLDER_WALLET) => ({ n: 59, slot: "2026-12-14T19:30:02Z", owners: [{ owner, settingsHash: "h", coins }] }) as unknown as RunFile;
const landed = { S1: "landed", S2: "landed" } as const;

describe("harvest cards", () => {
  it("takes every figure from the run", () => {
    expect(harvestCards(run([coin()]), landed)).toEqual([{ id: "59", run: 59, symbol: "WIF", mint: "M", line: "Rekt. Receipted. Still holding.", loss: "$5.53", down: "98.76%", kept: "99.5", cost: "0.50%", date: "14 Dec 2026", tx: "S1", demo: false }]);
  });
  it("gives the second harvest of a run its own address, and says when it is the demo wallet", () => {
    const c = harvestCards(run([coin(), coin({ symbol: "$POPCAT", tx: { signature: "S2", status: "CONFIRMED" } })], DEMO_WALLET), landed);
    expect(c.map((x) => [x.id, x.symbol, x.demo])).toEqual([["59", "WIF", true], ["59-2", "POPCAT", true]]);
  });
  it("makes none for a harvest that did not land, a test, one with no loss, or a coin that is not back in the wallet", () => {
    expect(harvestCards(run([coin()]), { S1: "did_not_land" })).toEqual([]);
    expect(harvestCards(run([coin()]), {})).toEqual([]);
    expect(harvestCards(run([coin({}, { note: "test harvest, no loss booked" })]), landed)).toEqual([]);
    expect(harvestCards(run([coin({}, { lossUsd: 0 })]), landed)).toEqual([]);
    expect(harvestCards(run([coin({ after: { ownerUnits: "0" } })]), landed)).toEqual([]);
    // Part of the bag sold and not bought back: 1,000 held, 100 sold, 900 left.
    expect(harvestCards(run([coin({ before: { ownerUnits: "1000000000" }, after: { ownerUnits: "900000000" } })]), landed)).toEqual([]);
    expect(harvestCards(run([coin({ before: { ownerUnits: "1000000000" }, after: { ownerUnits: "999500000" } })]), landed)[0]!.kept).toBe("999.5");
    expect(harvestCards(run([coin({ code: "NOTHING_TO_DO" })]), landed)).toEqual([]);
  });
  it("words the line by how far the coin fell, and the post promises nothing about tax", () => {
    expect([95, 60, 12, null].map((x) => cardLine(x))).toEqual(["Rekt. Receipted. Still holding.", "Took the L. Kept the coin.", "Booked the dip. Same bag.", "Booked the dip. Same bag."]);
    const post = cardPost(harvestCards(run([coin()]), landed)[0]!);
    expect(post).toContain("$WIF was down 98.76%. Harvo booked the $5.53 loss");
    expect(post).not.toMatch(/tax|save|profit/i);
    expect(post.length).toBeLessThan(230);
  });
  it("keeps an address for the same harvest while another one is still unconfirmed", () => {
    const r = run([coin({ symbol: "AAA", code: "PENDING", tx: { signature: "S1", status: "PENDING" } }), coin({ symbol: "BBB", tx: { signature: "S2", status: "CONFIRMED" } })]);
    expect(harvestCards(r, { S2: "landed" }).map((x) => [x.id, x.symbol])).toEqual([["59-2", "BBB"]]);
    expect(harvestCards(r, landed).map((x) => [x.id, x.symbol])).toEqual([["59", "AAA"], ["59-2", "BBB"]]);
  });
  it("turns a name into no link, handle or hidden text", () => {
    const name = (symbol: string) => harvestCards(run([coin({ symbol })]), landed)[0]!.symbol;
    expect(["evil.com/x", "@someone", "$WIF", "A\u202eB", "猫咪", "..."].map(name)).toEqual(["evilcomx", "someone", "WIF", "AB", "猫咪", "M"]);
  });
  it("shortens a very long name and reads only real addresses", () => {
    expect(harvestCards(run([coin({ symbol: "SUPERCALIFRAGILISTIC" })]), landed)[0]!.symbol).toBe("SUPERCALIFR…");
    expect(["59", "66-2", "0", "59-0", "59x", "../1", ""].map(parseCardId)).toEqual([{ run: 59, k: 1 }, { run: 66, k: 2 }, null, null, null, null, null]);
  });
});
