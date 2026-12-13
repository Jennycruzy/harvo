import { describe, expect, it, vi } from "vitest";
import { CgClient, CgError, parseTokenInfo, topPool } from "../agent/cg.js";
import { sha256 } from "../agent/hash.js";
import { token2022Supported, unsupportedExtensions } from "../agent/tokens.js";

const reply = (body: unknown, status = 200) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });

describe("CgClient", () => {
  it("caches one response per endpoint and records its hash", async () => {
    const body = JSON.stringify({ solana: { usd: 57.5 } });
    const f = vi.fn(async () => reply(body));
    const cg = new CgClient("k", f as unknown as typeof fetch);
    const a = await cg.solUsd();
    const b = await cg.solUsd();
    expect(f).toHaveBeenCalledTimes(1);
    expect(a.ref.sha256).toBe(sha256(body));
    expect(b.ref.fields).toEqual({ solUsd: 57.5 });
    expect(cg.refs).toHaveLength(1);
  });

  it("sends the key only as a header", async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => reply({ solana: { usd: 1 } }));
    await new CgClient("secret-key", f as unknown as typeof fetch).solUsd();
    const [url, init] = f.mock.calls[0]!;
    expect(url).not.toContain("secret-key");
    expect((init!.headers as Record<string, string>)["x-cg-pro-api-key"]).toBe("secret-key");
  });

  it("retries rate limits then succeeds", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(reply("slow down", 429))
      .mockResolvedValueOnce(reply({ solana: { usd: 2 } }));
    const cg = new CgClient("k", f as unknown as typeof fetch, async () => {});
    expect((await cg.solUsd()).json.solana.usd).toBe(2);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("fails loudly on a client error, without echoing the key", async () => {
    const f = vi.fn(async () => reply("no", 401));
    const cg = new CgClient("secret-key", f as unknown as typeof fetch, async () => {});
    const err = await cg.solUsd().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CgError);
    expect((err as CgError).status).toBe(401);
    expect((err as Error).message).not.toContain("secret-key");
  });

  it("builds the wallet endpoints with the plural networks parameter", async () => {
    const f = vi.fn(async (_u: string) => reply({ data: { attributes: { token_stats: [], balances: [] } } }));
    const cg = new CgClient("k", f as unknown as typeof fetch);
    await cg.walletPnl("W1");
    await cg.walletBalances("W1");
    expect(f.mock.calls.map((c) => c[0])).toEqual([
      "https://pro-api.coingecko.com/api/v3/onchain/wallets/W1/pnl?networks=solana",
      "https://pro-api.coingecko.com/api/v3/onchain/wallets/W1/balances?networks=solana",
    ]);
  });
});

describe("parsers", () => {
  it("reads the token info fields, treating odd values as unknown", () => {
    const info = parseTokenInfo({ data: { attributes: { gt_score: 84, mint_authority: "no", freeze_authority: "maybe", is_honeypot: "unknown", categories: ["Dog"], gt_category_ids: ["dog"], coingecko_coin_id: "x" } } });
    expect(info).toMatchObject({ gtScore: 84, mintAuthority: "no", freezeAuthority: "unknown", isHoneypot: "unknown", categoryIds: ["dog"] });
  });
  it("picks the deepest pool", () => {
    const top = topPool({ data: [
      { id: "a", attributes: { address: "A", name: "x", reserve_in_usd: "10" } },
      { id: "b", attributes: { address: "B", name: "y", reserve_in_usd: "5000" } },
      { id: "c", attributes: { address: "C", name: "z", reserve_in_usd: null } },
    ] });
    expect(top).toMatchObject({ address: "B", reserveUsd: 5000 });
    expect(topPool({ data: [] })).toBeNull();
  });
});

describe("token-2022 support", () => {
  it("allows metadata-only coins and rejects fee or hook coins", () => {
    expect(token2022Supported(["metadataPointer", "tokenMetadata"])).toBe(true);
    expect(token2022Supported(["metadataPointer", "transferFeeConfig"])).toBe(false);
    expect(unsupportedExtensions(["transferHook", "tokenMetadata"])).toEqual(["transferHook"]);
  });
});
