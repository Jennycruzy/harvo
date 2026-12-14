import { parseTokenInfo, topPool, type CgClient } from "./cg.js";
import { safetyFailure } from "./decide.js";
import type { CgRef } from "./types.js";

const money = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;

export interface Similar {
  mint: string;
  symbol: string;
  decimals: number;
  reserveUsd: number;
  category: string;
  /** CoinGecko token safety score, 0 to 100. */
  gtScore: number | null;
}

interface PoolsList {
  data: Array<{ attributes: { name: string; reserve_in_usd: string }; relationships: { base_token: { data: { id: string } }; network?: { data?: { id: string } } } }>;
  included?: Array<{ id: string; attributes: { symbol: string; decimals: number } }>;
}

/** A coin in the same category that was looked at and set aside, with the check that stopped it. */
export interface Rejected {
  mint: string;
  symbol: string;
  category: string;
  reserveUsd: number;
  why: string;
}

/** Coins in the same CoinGecko categories as `mint` with deep pools and a passing token check, deepest pool first within a category. */
export async function findSimilar(cg: CgClient, mint: string, opts: { max?: number; categories?: number } = {}): Promise<{ twins: Similar[]; refs: CgRef[]; rejected: Rejected[]; categories: string[] }> {
  const max = opts.max ?? 6;
  const refs: CgRef[] = [];
  const info = await cg.tokenInfo(mint);
  refs.push(info.ref);
  const parsed = parseTokenInfo(info.json);
  const twins: Similar[] = [];
  const rejected: Rejected[] = [];
  const categories = parsed.categoryIds.slice(0, opts.categories ?? 3);
  for (const cat of categories) {
    const r = await cg.get<PoolsList>(`/onchain/categories/${cat}/pools?include=base_token&sort=h24_volume_usd_desc&page=1`, () => ({}));
    refs.push(r.ref);
    for (const p of r.json.data) {
      if (twins.length >= max) break;
      const base = p.relationships.base_token.data.id.replace("solana_", "");
      const reserve = Number(p.attributes.reserve_in_usd);
      const symbol = r.json.included?.find((x) => x.id === p.relationships.base_token.data.id)?.attributes.symbol ?? base.slice(0, 4);
      if (p.relationships.network?.data?.id !== "solana" || base === mint || twins.some((t) => t.mint === base)) continue;
      if (!(reserve >= 250_000)) {
        if (rejected.length < 12 && !rejected.some((x) => x.mint === base)) rejected.push({ mint: base, symbol, category: cat, reserveUsd: Math.round(reserve), why: `its pool holds ${money(reserve)}, below the $250,000 minimum` });
        continue;
      }
      try {
        const bi = await cg.tokenInfo(base);
        const i = parseTokenInfo(bi.json);
        const bp = await cg.tokenPools(base);
        const pool = topPool(bp.json);
        const fail = safetyFailure(i, pool?.reserveUsd ?? null);
        if (fail !== null) {
          if (rejected.length < 12 && !rejected.some((x) => x.mint === base)) rejected.push({ mint: base, symbol, category: cat, reserveUsd: Math.round(reserve), why: fail });
          continue;
        }
        const tok = r.json.included?.find((x) => x.id === p.relationships.base_token.data.id);
        if (!tok) continue;
        refs.push(bi.ref, bp.ref);
        twins.push({ mint: base, symbol: tok.attributes.symbol, decimals: tok.attributes.decimals, reserveUsd: Math.round(reserve), category: cat, gtScore: i.gtScore });
      } catch {
        /* skip a coin CoinGecko cannot describe */
      }
    }
  }
  return { twins, refs, rejected, categories };
}
