import { describe, expect, it } from "vitest";
import { streamPrice } from "../agent/stream.js";
import { judgeQuote } from "../agent/decide.js";

function fakeSocket(script: (send: (m: unknown) => void) => void) {
  return () => {
    const ws: any = { sent: [] as string[], send(d: string) { this.sent.push(d); }, close() {}, onopen: null, onmessage: null, onerror: null, onclose: null };
    queueMicrotask(() => {
      ws.onopen?.();
      script((m) => ws.onmessage?.({ data: JSON.stringify(m) }));
    });
    return ws;
  };
}

describe("streamPrice", () => {
  it("subscribes, sets the token and returns the first price for it", async () => {
    const p = await streamPrice("k", "MINT", 1000, fakeSocket((send) => {
      send({ type: "ping" });
      send({ type: "confirm_subscription" });
      send({ c: "G", ta: "OTHER", p: 5 });
      send({ c: "G", ta: "MINT", p: 0.112, pa: "POOL", t: 1 });
    }));
    expect(p).toEqual({ priceUsd: 0.112, poolAddress: "POOL", at: 1 });
  });

  it("returns null when nothing arrives in time", async () => {
    expect(await streamPrice("k", "MINT", 30, fakeSocket(() => {}))).toBeNull();
  });

  it("returns null when the connection fails", async () => {
    expect(await streamPrice("k", "MINT", 500, () => { throw new Error("no"); })).toBeNull();
  });
});

describe("price gap with the stream", () => {
  const settings = { owner: "o", coins: [], thresholdPct: 10, minLossUsd: 1, maxCostPct: 1, country: "US" as const };
  it("aborts when the stream price is more than 1% from CoinGecko's", () => {
    expect(judgeQuote({ soldValueUsd: 10, returnedValueUsd: 9.99, impliedPriceUsd: 1, cgPriceUsd: 1, streamPriceUsd: 1.02 }, settings)).toMatchObject({ ok: false, code: "PRICE_GAP" });
  });
  it("is fine when the stream is missing (REST only)", () => {
    expect(judgeQuote({ soldValueUsd: 10, returnedValueUsd: 9.99, impliedPriceUsd: 1, cgPriceUsd: 1, streamPriceUsd: null }, settings).ok).toBe(true);
  });
});
