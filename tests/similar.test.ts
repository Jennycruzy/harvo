import { describe, expect, it } from "vitest";
import { findSimilar, isBroadCategory, sharedCategory } from "../agent/similar.js";

const ref = { endpoint: "x", sha256: "0".repeat(64) };
const info = (cats: string[], gt: number) => ({ json: { data: { attributes: { gt_category_ids: cats, categories: [], mint_authority: "no", freeze_authority: "no", is_honeypot: "unknown", gt_score: gt, coingecko_coin_id: `coin-${cats.join("-")}-${gt}` } } }, ref });
const pools = (reserve: number) => ({ json: { data: [{ id: "p", attributes: { address: "P", name: "x", reserve_in_usd: String(reserve) } }] }, ref });
const listing = (rows: Array<{ id: string; symbol: string; reserve: number }>) => ({
  json: {
    data: rows.map((r) => ({ attributes: { name: r.symbol, reserve_in_usd: String(r.reserve) }, relationships: { base_token: { data: { id: `solana_${r.id}` } }, network: { data: { id: "solana" } } } })),
    included: rows.map((r) => ({ id: `solana_${r.id}`, attributes: { symbol: r.symbol, decimals: 6 } })),
  },
  ref,
});

const idOf = (i: ReturnType<typeof info>) => i.json.data.attributes.coingecko_coin_id;

function fakeCg(over: { start: ReturnType<typeof info>; rows: Array<{ id: string; symbol: string; reserve: number }>; infoOf: Record<string, ReturnType<typeof info>>; poolOf: Record<string, number>; coinCats?: Record<string, string[]> }) {
  return {
    coinCategories: async (id: string) => ({ json: { categories: (over.coinCats ?? {})[id] ?? [] }, ref }),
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
        coinCats: { [idOf(info(["cat"], 80))]: ["Meme", "Cat-Themed Coins"] },
        rows: [{ id: "SMALL", symbol: "SMALL", reserve: 10_000 }, { id: "WEAK", symbol: "WEAK", reserve: 900_000 }, { id: "GOOD", symbol: "GOOD", reserve: 2_000_000 }],
        infoOf: { WEAK: info(["cat"], 20), GOOD: info(["cat"], 80) },
        poolOf: { WEAK: 900_000, GOOD: 2_000_000 },
      }),
      "START",
    );
    expect(r.twins.map((t) => t.symbol)).toEqual(["GOOD"]);
    expect(r.twins[0]!.matched).toBe("Cat-Themed Coins");
    expect(r.rejected.map((x) => [x.symbol, x.why])).toEqual([
      ["SMALL", "its pool holds $10,000, below the $250,000 minimum"],
      ["WEAK", "CoinGecko trust score is below the floor"],
    ]);
  });
});

describe("a similar coin must share a specific CoinGecko category", () => {
  const start = info(["charms"], 80);
  const rows = [{ id: "TRUMP", symbol: "TRUMP", reserve: 3_000_000 }, { id: "WIF", symbol: "WIF", reserve: 2_000_000 }];
  const base = { start, rows, infoOf: { TRUMP: info(["trump"], 70), WIF: info(["wif"], 90) }, poolOf: { TRUMP: 3_000_000, WIF: 2_000_000 } };
  const ids = { start: idOf(start), trump: idOf(info(["trump"], 70)), wif: idOf(info(["wif"], 90)) };

  it("a coin that shares only broad categories is not shown, and is listed as not close", async () => {
    const r = await findSimilar(fakeCg({ ...base, coinCats: { [ids.start]: ["Meme", "Solana Ecosystem", "Dog-Themed Coins"], [ids.trump]: ["Meme", "Solana Ecosystem", "Political Memes"], [ids.wif]: ["Meme", "Dog-Themed Coins"] } }), "START");
    expect(r.twins.map((t) => [t.symbol, t.matched])).toEqual([["WIF", "Dog-Themed Coins"]]);
    expect(r.rejected.find((x) => x.symbol === "TRUMP")).toMatchObject({ kind: "category" });
  });
  it("says no close match when nothing shares a specific category", async () => {
    const r = await findSimilar(fakeCg({ ...base, coinCats: { [ids.start]: ["Meme", "Dog-Themed Coins"], [ids.trump]: ["Meme"], [ids.wif]: ["Meme", "Cat-Themed Coins"] } }), "START");
    expect(r.twins).toEqual([]);
    const { noSimilarText } = await import("../agent/similartext.js");
    const t = noSimilarText("Bonk", r.categories, r.rejected, r.own);
    expect(t.line).toContain("No close match for Bonk.");
    expect(t.line).toContain("Dog-Themed Coins");
    expect(t.items).toHaveLength(2);
  });
  it("a coin with no readable category has no close match", async () => {
    const r = await findSimilar(fakeCg({ ...base, coinCats: {} }), "START");
    expect(r.twins).toEqual([]);
  });
});

describe("broad categories", () => {
  it("names the wide ones and leaves the themed ones", () => {
    for (const c of ["Meme", "Solana Ecosystem", "Solana Meme Coins", "Alameda Research Portfolio", "Layer 1 (L1)", "Made in USA"]) expect(isBroadCategory(c), c).toBe(true);
    for (const c of ["Dog-Themed Coins", "Cat-Themed Coins", "Political Memes", "Artificial Intelligence"]) expect(isBroadCategory(c), c).toBe(false);
  });
  it("shares the first specific category of the coin, ignoring case", () => {
    expect(sharedCategory(["Dog-Themed Coins"], ["meme", "dog-themed coins"])).toBe("Dog-Themed Coins");
    expect(sharedCategory(["Dog-Themed Coins"], ["Meme"])).toBeNull();
  });
});

describe("looking in the coin category when the onchain categories hold nothing close", () => {
  it("finds a coin that trades on Solana in the main category, and names the category", async () => {
    const start = info(["themed"], 80);
    const dogInfo = info(["dogs"], 90);
    const cg = {
      tokenInfo: async (m: string) => (m === "START" ? start : dogInfo),
      tokenPools: async () => pools(2_000_000),
      coinCategories: async (id: string) => ({ json: { categories: id === idOf(start) ? ["Meme", "Dog-Themed"] : ["Meme", "Dog-Themed"] }, ref }),
      coinCategoryMembers: async (name: string) => (name === "Dog-Themed" ? { json: [{ id: "eth-dog", symbol: "ed" }, { id: "sol-dog", symbol: "sd" }], ref } : null),
      get: async (path: string) => {
        if (path.startsWith("/coins/sol-dog")) return { json: { platforms: { solana: "SOLDOG" }, detail_platforms: { solana: { decimal_place: 6 } } }, ref };
        if (path.startsWith("/coins/eth-dog")) return { json: { platforms: { ethereum: "0xabc" } }, ref };
        return listing([]);
      },
    } as never;
    const r = await findSimilar(cg, "START");
    expect(r.twins.map((t) => [t.symbol, t.mint, t.matched, t.decimals])).toEqual([["SD", "SOLDOG", "Dog-Themed", 6]]);
  });
});
