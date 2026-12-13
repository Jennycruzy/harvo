import { describe, expect, it } from "vitest";
import { averageCost, parseTrades, type HarvestEvent, type Trade } from "../agent/cost.js";

const M = "COIN";
const buy = (time: string, units: number, price: number, tx = time): Trade => ({ time, tx, fromMint: "USDC", toMint: M, fromAmount: units * price, toAmount: units, priceFromUsd: 1, priceToUsd: price });
const sell = (time: string, units: number, price: number, tx = time): Trade => ({ time, tx, fromMint: M, toMint: "USDC", fromAmount: units, toAmount: units * price, priceFromUsd: price, priceToUsd: 1 });

describe("averageCost", () => {
  it("is the units-weighted price of the buys", () => {
    const r = averageCost(M, [buy("2026-12-01T00:00:00Z", 100, 1), buy("2026-12-02T00:00:00Z", 100, 3)], [], 200);
    expect(r?.avgCostUsd).toBeCloseTo(2, 9);
  });

  it("sells leave at the current average and do not change it", () => {
    const r = averageCost(M, [buy("2026-12-01T00:00:00Z", 100, 1), buy("2026-12-02T00:00:00Z", 100, 3), sell("2026-12-03T00:00:00Z", 100, 10)], [], 100);
    expect(r?.avgCostUsd).toBeCloseTo(2, 9);
    expect(r?.units).toBeCloseTo(100, 9);
  });

  it("walks oldest first even when the list arrives newest first", () => {
    const a = averageCost(M, [buy("2026-12-01T00:00:00Z", 100, 1), sell("2026-12-02T00:00:00Z", 50, 5), buy("2026-12-03T00:00:00Z", 50, 4)], [], 100);
    const b = averageCost(M, [buy("2026-12-03T00:00:00Z", 50, 4), sell("2026-12-02T00:00:00Z", 50, 5), buy("2026-12-01T00:00:00Z", 100, 1)], [], 100);
    expect(a).toEqual(b);
    // 100 @1, sell 50 at avg 1 leaves 50 @1, buy 50 @4 -> (50 + 200)/100
    expect(a?.avgCostUsd).toBeCloseTo(2.5, 9);
  });

  it("a harvest in the middle: sold units leave at the old average, rebought units carry the rebuy price", () => {
    const h: HarvestEvent = { time: "2026-12-05T00:00:00Z", tx: "H", soldUnits: 40, rebuyUnits: 39.9, rebuyPriceUsd: 0.5 };
    const r = averageCost(M, [buy("2026-12-01T00:00:00Z", 100, 1)], [h], 99.9);
    // 100 @1 -> sell 40 at 1 leaves 60 cost 60 -> add 39.9 at 0.5 = 19.95 -> 99.9 units, cost 79.95
    expect(r?.units).toBeCloseTo(99.9, 9);
    expect(r?.avgCostUsd).toBeCloseTo(79.95 / 99.9, 9);
  });

  it("ignores a trade that is the harvest transaction itself", () => {
    const h: HarvestEvent = { time: "2026-12-05T00:00:00Z", tx: "H", soldUnits: 40, rebuyUnits: 40, rebuyPriceUsd: 0.5 };
    const trades = [buy("2026-12-01T00:00:00Z", 100, 1), sell("2026-12-05T00:00:00Z", 40, 0.5, "H"), buy("2026-12-05T00:00:00Z", 40, 0.5, "H")];
    expect(averageCost(M, trades, [h], 100)?.units).toBeCloseTo(100, 9);
  });

  it("returns null with no position, or when the walk does not explain what the wallet holds", () => {
    expect(averageCost(M, [], [], 10)).toBeNull();
    expect(averageCost(M, [buy("2026-12-01T00:00:00Z", 100, 1)], [], 150)).toBeNull();
    expect(averageCost(M, [buy("2026-12-01T00:00:00Z", 100, 1)], [], 0)).toBeNull();
  });

  it("ignores hops of other tokens", () => {
    const hop: Trade = { time: "2026-12-01T00:00:00Z", tx: "x", fromMint: "SOL", toMint: "USDC", fromAmount: 1, toAmount: 50, priceFromUsd: 50, priceToUsd: 1 };
    expect(averageCost(M, [hop, buy("2026-12-01T00:00:01Z", 10, 2)], [], 10)?.avgCostUsd).toBeCloseTo(2, 9);
  });
});

describe("parseTrades", () => {
  it("reads CoinGecko wallet trades and drops anomalous ones", () => {
    const row = (anom: boolean) => ({ attributes: { block_timestamp: "2026-12-13T16:52:25Z", tx_hash: "T", from_token_address: "A", to_token_address: "B", from_token_amount: "1.5", to_token_amount: "43.6", price_from_in_usd: "0.99", price_to_in_usd: "0.024", is_anomalous: anom } });
    const t = parseTrades({ data: [row(false), row(true)] });
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ toAmount: 43.6, priceToUsd: 0.024, tx: "T" });
  });
});
