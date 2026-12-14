import { describe, expect, it, vi } from "vitest";
import { answerFromRun, buildFacts, dailyNote, modelText, numbersAllowed, templateNote } from "../agent/note.js";
import type { RunFile } from "../agent/record.js";

const run = (n: number, coins: unknown[], alerts?: string[]): RunFile =>
  ({ n, slot: "2026-12-14T10:00:00Z", version: "t", mode: "live", durationMs: 1, prevHash: "", hash: "", memoSig: null, alerts, owners: [{ owner: "o", settingsHash: "h", coins }] }) as unknown as RunFile;
const harvested = { mint: "m", symbol: "WIF", code: "HARVESTED", sentence: "Sold.", numbers: { lossUsd: 212.4 }, cg: [], quote: { costPct: 0.09 } };
const skipped = { mint: "b", symbol: "BONK", code: "PRICE_GAP", sentence: "The swap price and the CoinGecko price differ by more than 1%, so nothing was sent.", numbers: {}, cg: [] };

describe("facts and template", () => {
  const facts = buildFacts([run(1, [harvested, skipped]), run(2, [skipped]), run(3, [], ["MISSED"])]);
  it("counts only what the run files hold", () => {
    expect(facts[0]!.text).toBe("I checked 2 times today.");
    expect(facts.map((f) => f.text).join(" ")).toContain("1 slot was missed.");
    expect(facts.map((f) => f.text).join(" ")).toContain("$212.40");
    expect(facts.map((f) => f.text).join(" ")).toContain("BONK was skipped 2 times.");
  });
  it("the template note is the facts", () => {
    expect(templateNote(facts).text).toContain("I checked 2 times today.");
  });
});

describe("number checker", () => {
  const facts = buildFacts([run(1, [harvested])]);
  it("accepts numbers that were given", () => expect(numbersAllowed("I checked 1 times and booked $212.40.", facts).ok).toBe(true));
  it("rejects a number that was not given", () => expect(numbersAllowed("I booked $500.00 today.", facts)).toMatchObject({ ok: false, unknown: ["500.00"] }));
});

describe("model use", () => {
  const facts = buildFacts([run(1, [harvested])]);
  const reply = (content: string) => vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] })));
  it("refuses a model that is not free", async () => {
    await expect(modelText(facts, "x", { apiKey: "k", model: "openai/gpt-4o" })).rejects.toThrow(/free/);
  });
  it("uses the model text when its numbers check out", async () => {
    const n = await dailyNote(facts, { apiKey: "k", model: "a/b:free", doFetch: reply("I checked 1 times and booked $212.40 in losses.") as never });
    expect(n.source).toBe("model");
  });
  it("falls back to the template when the model invents a number", async () => {
    const n = await dailyNote(facts, { apiKey: "k", model: "a/b:free", doFetch: reply("I booked $999.00 today.") as never });
    expect(n.source).toBe("template");
    expect(n.text).toContain("$212.40");
  });
  it("falls back when the service fails", async () => {
    const n = await dailyNote(facts, { apiKey: "k", model: "a/b:free", doFetch: vi.fn(async () => new Response("no", { status: 500 })) as never });
    expect(n.source).toBe("template");
  });
});

describe("ask why", () => {
  it("answers only from the run file, about the coin named", async () => {
    const a = await answerFromRun(run(1, [harvested, skipped]), "why was BONK skipped?");
    expect(a.text).toContain("BONK");
    expect(a.text).not.toContain("WIF");
  });
});

describe("test harvests are never described as a loss", () => {
  const test = { mint: "m", symbol: "WIF", code: "HARVESTED", sentence: "Test harvest, no loss booked. Sold the coin at a loss and bought it back in one transaction.", numbers: { note: "test harvest, no loss booked", lossUsd: 0 }, cg: [], quote: { costPct: 0.2 } };
  it("the display sentence replaces the contradictory one in an old record", async () => {
    const { displaySentence, TEST_HARVEST_SENTENCE } = await import("../agent/decide.js");
    expect(displaySentence(test as never)).toBe(TEST_HARVEST_SENTENCE);
    expect(displaySentence({ code: "HARVESTED", sentence: "Sold at a loss.", numbers: { lossUsd: 5 } })).toBe("Sold at a loss.");
  });
  it("the daily note counts it as a test, not as a harvest that booked a loss", () => {
    const text = buildFacts([run(1, [test])]).map((f) => f.text).join(" ");
    expect(text).toContain("1 test harvest to prove the flow; no loss booked");
    expect(text).toContain("I harvested 0 times");
    expect(text).not.toMatch(/booked \$0\.00 of losses/);
  });
  it("ask why repeats the corrected sentence", async () => {
    const a = await answerFromRun(run(1, [test]), "what happened to WIF?");
    expect(a.text).toContain("to prove the flow; no loss booked");
    expect(a.text).not.toContain("at a loss");
  });
});

describe("several free models in order", () => {
  const facts = buildFacts([run(1, [harvested])]);
  const reply = (content: string) => vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] })));
  it("moves past a model whose text breaks the number check, and records which model wrote the note", async () => {
    const calls: string[] = [];
    const doFetch = vi.fn(async (_u: string, init?: RequestInit) => {
      const model = JSON.parse(String(init!.body)).model as string;
      calls.push(model);
      return new Response(JSON.stringify({ choices: [{ message: { content: model.startsWith("bad") ? "I booked $999.00." : "I checked 1 times and booked $212.40 in losses." } }] }));
    });
    const n = await dailyNote(facts, { apiKey: "k", models: ["bad/one:free", "good/two:free", "never/three:free"], doFetch: doFetch as never });
    expect(calls).toEqual(["bad/one:free", "good/two:free"]);
    expect(n).toMatchObject({ source: "model", model: "good/two:free" });
  });
  it("falls back to the template when every model fails the check", async () => {
    const n = await dailyNote(facts, { apiKey: "k", models: ["a/b:free", "c/d:free"], doFetch: reply("I booked $999.00.") as never });
    expect(n.source).toBe("template");
  });
});

describe("daily note when the model fails", () => {
  it("falls back to the template instead of throwing", async () => {
    const boom = vi.fn(async () => { throw new Error("timed out"); });
    const n = await dailyNote([{ id: 1, text: "Run 3 found nothing to sell." }], { apiKey: "k", models: ["a/b:free"], doFetch: boom as unknown as typeof fetch, timeoutMs: 10 });
    expect(n.source).toBe("template");
  });
});

describe("the daily note wording and scope", () => {
  const gap = { ...skipped, code: "PRICE_GAP" };
  const small = { ...skipped, code: "BELOW_MIN_LOSS", sentence: "The loss is smaller than the minimum you set, so nothing was done." };
  it("uses the singular for one", () => {
    const text = buildFacts([run(1, [harvested, gap])]).map((f) => f.text);
    expect(text).toContain("I checked 1 time today.");
    expect(text).toContain("I harvested 1 time and booked $212.40 of losses.");
    expect(text).toContain("BONK was skipped 1 time. " + gap.sentence);
    expect(text.join(" ")).not.toMatch(/\b1 times\b/);
  });
  it("writes one line per coin, however many reasons it was skipped for", () => {
    const facts = buildFacts([run(1, [gap]), run(2, [gap]), run(3, [small])]).map((f) => f.text).filter((t) => t.startsWith("BONK"));
    expect(facts).toEqual(["BONK was skipped 3 times. " + gap.sentence]);
  });
  it("covers only the runs of the UTC day it is given", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { recordRun, runsOfDay } = await import("../agent/record.js");
    const root = mkdtempSync(join(tmpdir(), "harvo-note-"));
    try {
      const body = (slot: string, coins: unknown[]) => ({ slot, version: "t", mode: "live" as const, durationMs: 1, owners: [{ owner: "o", settingsHash: "h", coins: coins as never }] });
      await recordRun(root, body("2026-12-13T16:53:57Z", [{ ...harvested, numbers: { note: "test harvest, no loss booked", lossUsd: 0 } }]));
      await recordRun(root, body("2026-12-14T09:00:00Z", [gap]));
      const today = runsOfDay(root, new Date("2026-12-14T10:00:00Z"));
      expect(today.map((r) => r.n)).toEqual([2]);
      const text = buildFacts(today).map((f) => f.text).join(" ");
      expect(text).not.toMatch(/test harvest/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("older notes", () => {
  it("marks a note without a version as written before the counting fix, and a new one as current", async () => {
    const { isOlderNote, NOTE_VERSION, OLDER_NOTE_LABEL } = await import("../agent/note.js");
    expect(isOlderNote({ text: "I harvested 1 times", source: "template" } as never)).toBe(true);
    expect(isOlderNote(templateNote(buildFacts([run(1, [harvested])])))).toBe(false);
    expect(templateNote([]).v).toBe(NOTE_VERSION);
    expect(isOlderNote(undefined)).toBe(false);
    expect(OLDER_NOTE_LABEL).toBe("Older note, written before a counting fix; see the runs for that day.");
  });
  it("a note written by a model carries the version too", async () => {
    const n = await dailyNote(buildFacts([run(1, [harvested])]), { apiKey: "k", model: "a/b:free", doFetch: (async () => new Response(JSON.stringify({ choices: [{ message: { content: "I checked 1 time today." } }] }))) as never });
    expect(n.v).toBe(2);
  });
});
