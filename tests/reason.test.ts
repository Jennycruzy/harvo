import { describe, expect, it, vi } from "vitest";
import { budgetedReasons, reasonFacts, templateReason, writeReason, reasonLabel } from "../agent/reason.js";

const coin = {
  symbol: "REAL", code: "PRICE_GAP" as const, sentence: "The swap price and the CoinGecko price differ by more than 1%, so nothing was sent.",
  numbers: { priceUsd: 0.07, avgCostUsd: 5.6, lossPct: 98.8, poolReserveUsd: 15958 },
  quote: { gapPct: 18.06, costPct: 0.5 } as never,
  checks: [{ name: "return", pass: false, detail: "x" }, { name: "simulation", pass: true, detail: "ok" }],
};
const reply = (content: string) => vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] })));
const opts = (f: unknown) => ({ apiKey: "k", models: ["a/b:free"], doFetch: f as typeof fetch });

describe("reason", () => {
  it("is built from the record's own numbers", () => {
    const t = reasonFacts(coin).map((f) => f.text).join(" ");
    expect(t).toMatch(/differ by more than 1%/);
    expect(t).toMatch(/98\.8% below/);
    expect(t).toMatch(/\$15,958/);
    expect(t).toMatch(/return/);
  });
  it("uses the model text when every number in it is a known fact, and says which model", async () => {
    const r = await writeReason(coin, opts(reply("REAL fell 98.8% below cost, but the swap price was 18.06% off CoinGecko, so the agent skipped it.")));
    expect(r.source).toBe("model");
    expect(r.model).toBe("a/b:free");
    expect(reasonLabel(r).text).toBe("Explained by AI from the recorded numbers (a free model)");
    expect(reasonLabel(r).title).toBe("a/b:free");
  });
  it("falls back to the template, labelled, when the model invents a number", async () => {
    const r = await writeReason(coin, opts(reply("REAL fell 77% so the agent skipped it.")));
    expect(r.source).toBe("template");
    expect(reasonLabel(r)).toEqual({ text: "Written from template" });
  });
  it("falls back to the template when the model fails or throws", async () => {
    expect((await writeReason(coin, opts(vi.fn(async () => new Response("no", { status: 500 }))))).source).toBe("template");
    expect((await writeReason(coin, opts(vi.fn(async () => { throw new Error("down"); })))).source).toBe("template");
  });
  it("writes the template when no model is configured", async () => {
    expect(await writeReason(coin)).toEqual(templateReason(coin));
  });
  it("refuses a model that is not free", async () => {
    const r = await writeReason(coin, { apiKey: "k", models: ["paid/model"], doFetch: reply("x") as never });
    expect(r.source).toBe("template");
  });
});

describe("reason time budget", () => {
  it("stops asking models once the run's budget is spent and labels the rest as template", async () => {
    let t = 0;
    const slow = vi.fn(async () => { t += 40_000; return new Response(JSON.stringify({ choices: [{ message: { content: "REAL was 98.8% below its average cost, so the agent looked at it." } }] })); });
    const explain = budgetedReasons(opts(slow), 60_000, () => t);
    expect((await explain(coin)).source).toBe("model");
    expect((await explain(coin)).source).toBe("model");
    const third = await explain(coin);
    expect(third.source).toBe("template");
    expect(slow).toHaveBeenCalledTimes(2);
  });
  it("uses the template with no key and never calls a model", async () => {
    expect((await budgetedReasons(undefined, 60_000)(coin)).source).toBe("template");
  });
});

describe("reason text and request", () => {
  it("does not repeat the outcome label in the template", () => {
    const t = templateReason({ ...coin, code: "SIMULATED" as never, sentence: "SIMULATED, NOTHING SENT. The agent would have sold and bought back this coin." }).text;
    expect(t).not.toMatch(/^SIMULATED/);
    expect(t).not.toMatch(/^The agent would have sold/);
    expect(t).toMatch(/^REAL price was/);
  });
  it("asks thinking models for low effort and leaves room for the answer", async () => {
    const f = reply("REAL was 98.8% below its average cost.");
    await writeReason(coin, opts(f));
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.max_tokens).toBeGreaterThanOrEqual(1000);
    expect(body.reasoning).toEqual({ effort: "low", exclude: true });
  });
});

describe("a coin above its cost", () => {
  it("says above, never a negative 'below'", () => {
    const t = reasonFacts({ ...coin, numbers: { priceUsd: 0.114, avgCostUsd: 0.113, lossPct: -1.2 } }).map((f) => f.text).join(" ");
    expect(t).toMatch(/1\.2% above its average cost/);
    expect(t).not.toMatch(/-1\.2%/);
  });
});

describe("reasonLabel", () => {
  it("names the model in plain words and keeps the raw id for the hover only", () => {
    const l = reasonLabel({ text: "x", source: "model", model: "nvidia/nemotron-3-ultra-550b-a55b:free" });
    expect(l.text).toBe("Explained by AI from the recorded numbers (Nemotron 3 Ultra, free model)");
    expect(l.text).not.toContain("550b");
    expect(l.title).toBe("nvidia/nemotron-3-ultra-550b-a55b:free");
  });
  it("names the other default models", () => {
    expect(reasonLabel({ text: "x", source: "model", model: "google/gemma-4-31b-it:free" }).text).toContain("(Gemma 4 31B, free model)");
  });
});

describe("hasReason", () => {
  it("is false for a missing, empty or blank reason, so no label or toggle is shown", async () => {
    const { hasReason } = await import("../agent/reason.js");
    expect(hasReason(undefined)).toBe(false);
    expect(hasReason(null)).toBe(false);
    expect(hasReason({ text: "", source: "template" })).toBe(false);
    expect(hasReason({ text: "   ", source: "template" })).toBe(false);
    expect(hasReason({ text: "It was sold.", source: "template" })).toBe(true);
  });
});

import { reasonOptionsFromEnv } from "../agent/reason.js";
describe("reasonOptionsFromEnv", () => {
  it("uses the template when no key is set", () => {
    expect(reasonOptionsFromEnv({})).toBeUndefined();
  });
  it("uses only free models by default and takes the key from the environment", () => {
    const o = reasonOptionsFromEnv({ OPENROUTER_API_KEY: "k-test" })!;
    expect(o.apiKey).toBe("k-test");
    expect(o.models.length).toBeGreaterThan(0);
    expect(o.models.every((m) => m.endsWith(":free"))).toBe(true);
  });
  it("lets NOTE_MODEL choose the models", () => {
    expect(reasonOptionsFromEnv({ OPENROUTER_API_KEY: "k", NOTE_MODEL: "a:free, b:free" })!.models).toEqual(["a:free", "b:free"]);
  });
});
