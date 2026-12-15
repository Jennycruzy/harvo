import { describe, expect, it, vi } from "vitest";
import { explainer, needsExplaining } from "../agent/reasonnow.js";
import type { Reason, ReasonOptions } from "../agent/reason.js";
import type { CoinRecord } from "../agent/record.js";

const coin = ({ mint: "M", symbol: "WIF", code: "HARVESTED", sentence: "s", numbers: { priceUsd: 0.1, avgCostUsd: 0.2 }, reason: { text: "Sold the coin. The loss was $5.", source: "template" } as Reason }) as unknown as CoinRecord;
const opts: ReasonOptions = { apiKey: "x", models: ["a:free"] };
const model: Reason = { text: "Explained.", source: "model", model: "a:free" };

describe("needsExplaining", () => {
  it("is a confirmed harvest whose stored reason came from the template", () => {
    expect(needsExplaining(coin)).toBe(true);
    expect(needsExplaining({ ...coin, reason: model } as CoinRecord)).toBe(false);
    expect(needsExplaining({ ...coin, code: "NOTHING_TO_DO" } as CoinRecord)).toBe(false);
    expect(needsExplaining({ ...coin, reason: undefined } as CoinRecord)).toBe(false);
  });
});

describe("explainer", () => {
  it("does nothing without a key", async () => {
    const write = vi.fn();
    expect(await explainer(undefined, write)(65, coin)).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });
  it("asks once per run and coin, and keeps the answer", async () => {
    const write = vi.fn(async () => model);
    const ex = explainer(opts, write);
    expect(await ex(65, coin)).toEqual(model);
    expect(await ex(65, coin)).toEqual(model);
    expect(write).toHaveBeenCalledTimes(1);
    await ex(66, coin);
    expect(write).toHaveBeenCalledTimes(2);
  });
  it("shares one call between views that arrive together", async () => {
    const write = vi.fn(async () => model);
    const ex = explainer(opts, write);
    await Promise.all([ex(65, coin), ex(65, coin), ex(65, coin)]);
    expect(write).toHaveBeenCalledTimes(1);
  });
  it("a template answer (the model failed or broke the number check) is no answer, and is not retried for ten minutes", async () => {
    let t = 0;
    const write = vi.fn(async (): Promise<Reason> => ({ text: "t", source: "template" }));
    const ex = explainer(opts, write, () => t);
    expect(await ex(65, coin)).toBeNull();
    t = 9 * 60_000;
    expect(await ex(65, coin)).toBeNull();
    expect(write).toHaveBeenCalledTimes(1);
    t = 11 * 60_000;
    await ex(65, coin);
    expect(write).toHaveBeenCalledTimes(2);
  });
  it("a thrown error is no answer", async () => {
    expect(await explainer(opts, async () => { throw new Error("down"); })(65, coin)).toBeNull();
  });
});
