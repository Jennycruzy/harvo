import { describe, expect, it } from "vitest";
import { findSimilar } from "../agent/similar.js";

const ref = { endpoint: "x", sha256: "0".repeat(64) };
const info = (cats: string[], gt: number) => ({ json: { data: { attributes: { gt_category_ids: cats, categories: [], mint_authority: "no", freeze_authority: "no", is_honeypot: "unknown", gt_score: gt } } }, ref });
const pools = (reserve: number) => ({ json: { data: [{ id: "p", attributes: { address: "P", name: "x", reserve_in_usd: String(reserve) } }] }, ref });
const listing = (rows: Array<{ id: string; symbol: string; reserve: number }>) => ({
  json: {
    data: rows.map((r) => ({ attributes: { name: r.symbol, reserve_in_usd: String(r.reserve) }, relationships: { base_token: { data: { id: `solana_${r.id}` } }, network: { data: { id: "solana" } } } })),
    included: rows.map((r) => ({ id: `solana_${r.id}`, attributes: { symbol: r.symbol, decimals: 6 } })),
  },
  ref,
});

function fakeCg(over: { start: ReturnType<typeof info>; rows: Array<{ id: string; symbol: string; reserve: number }>; infoOf: Record<string, ReturnType<typeof info>>; poolOf: Record<string, number> }) {
  return {
    tokenInfo: async (m: string) => (m === "START" ? over.start : over.infoOf[m]!),
    tokenPools: async (m: string) => pools(over.poolOf[m] ?? 0),
    get: async () => listing(over.rows),
  } as never;
}

describe("findSimilar", () => {
  it("returns no categories when CoinGecko lists none", async () => {
    const r = await findSimilar(fakeCg({ start: info([], 80), rows: [], infoOf: {}, poolOf: {} }), "START");
    expect(r).toMatchObject({ twins: [], rejected: [], categories: [] });
  });
  it("keeps the coin that passes and names the check that stopped each other", async () => {
    const r = await findSimilar(
      fakeCg({
        start: info(["cat"], 80),
        rows: [{ id: "SMALL", symbol: "SMALL", reserve: 10_000 }, { id: "WEAK", symbol: "WEAK", reserve: 900_000 }, { id: "GOOD", symbol: "GOOD", reserve: 2_000_000 }],
        infoOf: { WEAK: info(["cat"], 20), GOOD: info(["cat"], 80) },
        poolOf: { WEAK: 900_000, GOOD: 2_000_000 },
      }),
      "START",
    );
    expect(r.twins.map((t) => t.symbol)).toEqual(["GOOD"]);
    expect(r.rejected.map((x) => [x.symbol, x.why])).toEqual([
      ["SMALL", "its pool holds $10,000, below the $250,000 minimum"],
      ["WEAK", "CoinGecko trust score is below the floor"],
    ]);
  });
});
