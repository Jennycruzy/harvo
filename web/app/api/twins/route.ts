import { PublicKey } from "@solana/web3.js";
import { parseTokenInfo, topPool } from "@agent/cg";
import { safetyFailure } from "@agent/decide";
import { cgClient } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";

interface PoolsList {
  data: Array<{ attributes: { name: string; reserve_in_usd: string }; relationships: { base_token: { data: { id: string } }; network?: { data?: { id: string } } } }>;
  included?: Array<{ id: string; attributes: { symbol: string; decimals: number } }>;
}

/** Coins in the same CoinGecko category with deep pools and a passing token check. */
export async function GET(req: Request) {
  const blocked = limited(req, "twins", 15);
  if (blocked) return blocked;
  try {
    const mint = new URL(req.url).searchParams.get("mint") ?? "";
    new PublicKey(mint);
    const cg = cgClient();
    const info = parseTokenInfo((await cg.tokenInfo(mint)).json);
    const twins: Array<{ mint: string; symbol: string; decimals: number; reserveUsd: number; category: string }> = [];
    for (const cat of info.categoryIds.slice(0, 3)) {
      const r = await cg.get<PoolsList>(`/onchain/categories/${cat}/pools?include=base_token&sort=h24_volume_usd_desc&page=1`, () => ({}));
      for (const p of r.json.data) {
        if (twins.length >= 6) break;
        const base = p.relationships.base_token.data.id.replace("solana_", "");
        const reserve = Number(p.attributes.reserve_in_usd);
        if (p.relationships.network?.data?.id !== "solana" || base === mint || twins.some((t) => t.mint === base) || !(reserve >= 250_000)) continue;
        try {
          const i = parseTokenInfo((await cg.tokenInfo(base)).json);
          const pool = topPool((await cg.tokenPools(base)).json);
          if (safetyFailure(i, pool?.reserveUsd ?? null) !== null) continue;
          const tok = r.json.included?.find((x) => x.id === p.relationships.base_token.data.id);
          if (!tok) continue;
          twins.push({ mint: base, symbol: tok.attributes.symbol, decimals: tok.attributes.decimals, reserveUsd: Math.round(reserve), category: cat });
        } catch {
          /* skip a coin CoinGecko cannot describe */
        }
      }
    }
    return json({ twins });
  } catch (e) {
    return fail(e);
  }
}
