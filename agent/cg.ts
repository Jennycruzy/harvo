import { CG_BASE } from "./constants.js";
import { sha256 } from "./hash.js";
import type { TradesResponse } from "./cost.js";
import type { CgRef, TokenInfo } from "./types.js";

export interface CgResult<T = unknown> {
  json: T;
  ref: CgRef;
}

export class CgError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type Fetch = typeof fetch;

/**
 * CoinGecko client for one run. Each endpoint is fetched once and cached, and the
 * sha256 of every raw response is kept so a run file can point at what was read.
 */
export class CgClient {
  private cache = new Map<string, Promise<{ text: string; sha: string }>>();
  readonly refs: CgRef[] = [];
  calls = 0;

  constructor(
    private readonly apiKey: string,
    private readonly doFetch: Fetch = fetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private async raw(path: string): Promise<{ text: string; sha: string }> {
    let entry = this.cache.get(path);
    if (!entry) {
      entry = this.fetchWithRetry(path);
      this.cache.set(path, entry);
      entry.catch(() => this.cache.delete(path));
    }
    return entry;
  }

  private async fetchWithRetry(path: string): Promise<{ text: string; sha: string }> {
    let lastStatus = 0;
    for (let i = 0; i < 3; i++) {
      this.calls++;
      const res = await this.doFetch(CG_BASE + path, {
        headers: { "x-cg-pro-api-key": this.apiKey, accept: "application/json" },
      });
      lastStatus = res.status;
      if (res.ok) {
        const text = await res.text();
        return { text, sha: sha256(text) };
      }
      if (res.status === 429 || res.status >= 500) {
        await this.sleep(500 * 2 ** i);
        continue;
      }
      break;
    }
    throw new CgError(`CoinGecko ${path.split("?")[0]} failed with status ${lastStatus}`, lastStatus);
  }

  /** Fetch an endpoint and record which fields the caller used. */
  async get<T>(path: string, pick: (json: T) => Record<string, unknown>): Promise<CgResult<T>> {
    const { text, sha } = await this.raw(path);
    const json = JSON.parse(text) as T;
    const ref: CgRef = { endpoint: path.split("?")[0] ?? path, sha256: sha, fields: pick(json) };
    if (!this.refs.some((r) => r.endpoint === ref.endpoint && r.sha256 === ref.sha256)) this.refs.push(ref);
    return { json, ref };
  }

  async walletPnl(wallet: string) {
    return this.get<PnlResponse>(`/onchain/wallets/${wallet}/pnl?networks=solana`, (j) => ({
      tokens: j.data.attributes.token_stats.length,
    }));
  }

  async walletBalances(wallet: string) {
    return this.get<BalancesResponse>(`/onchain/wallets/${wallet}/balances?networks=solana`, (j) => ({
      holdings: j.data.attributes.balances.length,
    }));
  }

  /** Wallet trades, newest first, one page at a time. */
  async walletTrades(wallet: string, page = 1) {
    return this.get<TradesResponse>(`/onchain/networks/solana/wallets/${wallet}/trades?page=${page}`, (j) => ({ trades: j.data?.length ?? 0, page }));
  }

  async tokenPrices(mints: string[]) {
    const list = mints.join(",");
    return this.get<PriceResponse>(`/onchain/simple/networks/solana/token_price/${list}`, (j) => ({
      prices: j.data.attributes.token_prices,
    }));
  }

  async tokenInfo(mint: string) {
    return this.get<InfoResponse>(`/onchain/networks/solana/tokens/${mint}/info`, (j) => {
      const info = parseTokenInfo(j);
      return { ...info };
    });
  }

  /** The CoinGecko category names of a coin, from its coin page (for example "Dog-Themed Coins"). */
  async coinCategories(coinId: string) {
    return this.get<{ categories?: Array<string | null> }>(`/coins/${encodeURIComponent(coinId)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparklines=false`, (j) => ({ categories: (j.categories ?? []).filter(Boolean) }));
  }

  /** The biggest coins of a CoinGecko category by name (for example "Dog-Themed"), or null when the category list has no such name. */
  async coinCategoryMembers(name: string) {
    const list = await this.get<Array<{ category_id: string; name: string }>>("/coins/categories/list", (j) => ({ categories: j.length }));
    const id = list.json.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase())?.category_id;
    if (!id) return null;
    return this.get<Array<{ id: string; symbol: string }>>(`/coins/markets?vs_currency=usd&category=${encodeURIComponent(id)}&order=market_cap_desc&per_page=12&page=1`, (j) => ({ coins: j.length, category: id }));
  }

  async tokenPools(mint: string) {
    return this.get<PoolsResponse>(`/onchain/networks/solana/tokens/${mint}/pools?page=1`, (j) => ({
      top: topPool(j),
    }));
  }

  /** Hourly candles for one pool, newest first. Each candle is [unix seconds, open, high, low, close, volume]. */
  async poolHourly(pool: string, limit = 168 /* CANDLE_HOURS in dip.ts */) {
    return this.get<OhlcvResponse>(`/onchain/networks/solana/pools/${pool}/ohlcv/hour?aggregate=1&limit=${limit}&currency=usd`, (j) => ({
      candles: j.data?.attributes?.ohlcv_list?.length ?? 0,
    }));
  }

  /** SOL price history in USD between two unix times (seconds). */
  async solPriceRange(from: number, to: number) {
    return this.get<{ prices: Array<[number, number]> }>(`/coins/solana/market_chart/range?vs_currency=usd&from=${from}&to=${to}`, (j) => ({ points: j.prices.length, from, to }));
  }

  async solUsd() {
    return this.get<{ solana: { usd: number } }>(`/simple/price?ids=solana&vs_currencies=usd`, (j) => ({
      solUsd: j.solana.usd,
    }));
  }
}

export interface PnlResponse {
  data: {
    attributes: {
      token_stats: Array<{
        address: string;
        symbol: string;
        decimals: number;
        average_buy_price_usd: string | null;
        realized_pnl_usd?: string;
        unrealized_pnl_usd?: string;
      }>;
    };
  };
}

export interface BalancesResponse {
  data: {
    attributes: {
      balances: Array<{
        address: string;
        token_type: string;
        symbol: string;
        name: string;
        decimals: number;
        balance_raw: string;
        price_usd: string | null;
        value_usd: string | null;
      }>;
    };
  };
}

export interface PriceResponse {
  data: { attributes: { token_prices: Record<string, string | null> } };
}

export interface InfoResponse {
  data: {
    attributes: {
      gt_score: number | null;
      mint_authority?: string;
      freeze_authority?: string;
      is_honeypot?: string;
      categories?: string[];
      gt_category_ids?: string[];
      coingecko_coin_id?: string | null;
    };
  };
}

export interface OhlcvResponse {
  data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
}

export interface PoolsResponse {
  data: Array<{
    id: string;
    attributes: {
      address: string;
      name: string;
      reserve_in_usd: string | null;
    };
    relationships?: { dex?: { data?: { id: string } } };
  }>;
}

const tri = (v: string | undefined): "yes" | "no" | "unknown" => (v === "yes" || v === "no" ? v : "unknown");

export function parseTokenInfo(j: InfoResponse): TokenInfo {
  const a = j.data.attributes;
  return {
    gtScore: typeof a.gt_score === "number" ? a.gt_score : null,
    mintAuthority: tri(a.mint_authority),
    freezeAuthority: tri(a.freeze_authority),
    isHoneypot: tri(a.is_honeypot),
    categories: a.categories ?? [],
    categoryIds: a.gt_category_ids ?? [],
    coingeckoCoinId: a.coingecko_coin_id ?? null,
  };
}

export function topPool(j: PoolsResponse): { address: string; dex: string | null; reserveUsd: number } | null {
  let best: { address: string; dex: string | null; reserveUsd: number } | null = null;
  for (const p of j.data ?? []) {
    const reserve = Number(p.attributes.reserve_in_usd);
    if (!Number.isFinite(reserve)) continue;
    if (!best || reserve > best.reserveUsd) {
      best = { address: p.attributes.address, dex: p.relationships?.dex?.data?.id ?? null, reserveUsd: reserve };
    }
  }
  return best;
}
