import { parseTokenInfo, topPool, type CgClient } from "./cg.js";
import { safetyFailure } from "./decide.js";
import { mapLimit } from "./pool.js";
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
  /** The specific CoinGecko category this coin shares with the one it is similar to, for example "Dog-Themed Coins". */
  matched?: string;
}

/**
 * Categories too wide to make two coins similar: almost every Solana coin is in them. A twin must share a category that is
 * not one of these, such as "Dog-Themed Coins" or "Cat-Themed Coins".
 */
const BROAD = [/^meme$/i, /^memecoins?$/i, /ecosystem$/i, /portfolio/i, /capital/i, /^made in /i, /^alleged sec/i, /^layer ?[12]/i, /smart contract/i, /^solana meme/i, /^pump\.?fun/i, /^(binance|coinbase|okx|bybit|robinhood)\b/i, /index$/i, /^governance$/i, /^defi$/i, /^trending/i];
export const isBroadCategory = (name: string): boolean => BROAD.some((re) => re.test(name.trim()));

/** The specific category two coins share, from their CoinGecko category names; null when they share only broad ones or none. */
export function sharedCategory(own: string[], other: string[]): string | null {
  const theirs = new Set(other.map((c) => c.trim().toLowerCase()));
  return own.find((c) => theirs.has(c.trim().toLowerCase()) && !isBroadCategory(c)) ?? null;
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
  /** "category" when the coin passed every check but is not close enough to the original. */
  kind?: "category";
}

interface CoinPage {
  platforms?: Record<string, string | null>;
  detail_platforms?: Record<string, { decimal_place?: number | null; contract_address?: string } | undefined>;
}

/**
 * Coins like `mint` with deep pools and a passing token check. A coin counts as similar only when it shares the first
 * specific CoinGecko category the original is listed in (for example "Dog-Themed"); broad ones such as "Meme" or
 * "Solana Ecosystem" do not count. Candidates come from the onchain category pools first, then from the coin category itself.
 */
export async function findSimilar(cg: CgClient, mint: string, opts: { max?: number; categories?: number } = {}): Promise<{ twins: Similar[]; refs: CgRef[]; rejected: Rejected[]; categories: string[]; own: string[] }> {
  const max = opts.max ?? 6;
  const refs: CgRef[] = [];
  const info = await cg.tokenInfo(mint);
  refs.push(info.ref);
  const parsed = parseTokenInfo(info.json);
  const twins: Similar[] = [];
  const rejected: Rejected[] = [];
  const categories = parsed.categoryIds.slice(0, opts.categories ?? 3);
  // The coin's own CoinGecko categories decide what counts as similar.
  let own: string[] = [];
  if (parsed.coingeckoCoinId) {
    try {
      const c = await cg.coinCategories(parsed.coingeckoCoinId);
      refs.push(c.ref);
      own = (c.json.categories ?? []).filter((x): x is string => Boolean(x));
    } catch {
      /* without the coin's categories nothing can be called close */
    }
  }
  const specific = own.filter((c) => !isBroadCategory(c));
  const main = specific[0];
  const reject = (r: Rejected) => {
    if (rejected.length < 12 && !rejected.some((x) => x.mint === r.mint)) rejected.push(r);
  };

  /** Reserve, token check and category match for one candidate; adds it to the twins when all pass. */
  async function consider(base: string, symbol: string, decimals: number | null, reserve: number, cat: string): Promise<void> {
    if (base === mint || twins.some((t) => t.mint === base)) return;
    if (!(reserve >= 250_000)) return reject({ mint: base, symbol, category: cat, reserveUsd: Math.round(reserve), why: `its pool holds ${money(reserve)}, below the $250,000 minimum` });
    try {
      const bi = await cg.tokenInfo(base);
      const i = parseTokenInfo(bi.json);
      const bp = await cg.tokenPools(base);
      const pool = topPool(bp.json);
      const fail = safetyFailure(i, pool?.reserveUsd ?? null);
      if (fail !== null) return reject({ mint: base, symbol, category: cat, reserveUsd: Math.round(reserve), why: fail });
      let matched: string | null = null;
      if (i.coingeckoCoinId && main) {
        try {
          const tc = await cg.coinCategories(i.coingeckoCoinId);
          refs.push(tc.ref);
          matched = sharedCategory([main], (tc.json.categories ?? []).filter((x): x is string => Boolean(x)));
        } catch {
          /* an unreadable coin cannot be called close */
        }
      }
      if (matched === null) {
        return reject({ mint: base, symbol, category: cat, reserveUsd: Math.round(reserve), kind: "category", why: main ? `it is not in ${main}, this coin's main CoinGecko category, so it is not close` : "CoinGecko lists no specific category for this coin, so no coin can be called close to it" });
      }
      if (decimals === null) return;
      refs.push(bi.ref, bp.ref);
      twins.push({ mint: base, symbol, decimals, reserveUsd: Math.round(reserve), category: cat, gtScore: i.gtScore, matched });
    } catch {
      /* skip a coin CoinGecko cannot describe */
    }
  }

  for (const cat of categories) {
    const r = await cg.get<PoolsList>(`/onchain/categories/${cat}/pools?include=base_token&sort=h24_volume_usd_desc&page=1`, () => ({}));
    refs.push(r.ref);
    for (const p of r.json.data) {
      if (twins.length >= max) break;
      const base = p.relationships.base_token.data.id.replace("solana_", "");
      const tok = r.json.included?.find((x) => x.id === p.relationships.base_token.data.id);
      if (p.relationships.network?.data?.id !== "solana") continue;
      await consider(base, tok?.attributes.symbol ?? base.slice(0, 4), tok?.attributes.decimals ?? null, Number(p.attributes.reserve_in_usd), cat);
    }
  }

  // The onchain categories are often themes of their own, so look in the coin category itself when nothing close was found there.
  if (twins.length === 0 && main && cg.coinCategoryMembers) {
    try {
      const members = await cg.coinCategoryMembers(main);
      if (members) {
        refs.push(members.ref);
        // Which of the biggest members trade on Solana: their coin pages are read a few at a time.
        const pages = await mapLimit(members.json.slice(0, 12), 6, async (m) => {
          try {
            const page = await cg.get<CoinPage>(`/coins/${encodeURIComponent(m.id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparklines=false`, () => ({}));
            const base = page.json.platforms?.solana;
            const decimals = page.json.detail_platforms?.solana?.decimal_place;
            return base && typeof decimals === "number" ? { base, decimals, symbol: m.symbol.toUpperCase() } : null;
          } catch {
            return null;
          }
        });
        for (const m of pages) {
          if (!m || twins.length >= max) continue;
          try {
            const pools = await cg.tokenPools(m.base);
            await consider(m.base, m.symbol, m.decimals, topPool(pools.json)?.reserveUsd ?? 0, main);
          } catch {
            /* skip a member CoinGecko cannot describe */
          }
        }
      }
    } catch {
      /* the onchain search stands */
    }
  }
  return { twins, refs, rejected, categories, own };
}
