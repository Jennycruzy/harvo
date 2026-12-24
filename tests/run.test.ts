import { Keypair, PublicKey } from "@solana/web3.js";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CgClient } from "../agent/cg.js";
import { AGENT_ADDRESS } from "../agent/constants.js";
import { settingsHash } from "../agent/hash.js";
import { readIndex, stats, verifyChain, coinHistory } from "../agent/record.js";
import { runSlot } from "../agent/run.js";
import { watchdog } from "../agent/watchdog.js";
import type { Settings } from "../agent/types.js";

const OWNER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";

const settings: Settings = {
  owner: OWNER,
  coins: [{ mint: MINT, symbol: "WIF", decimals: 6, ata: "11111111111111111111111111111112", budget: "1000000000", pack: "same" }],
  thresholdPct: 10,
  minLossUsd: 1,
  maxCostPct: 1,
  country: "US",
};

function fakeFetch(price: number, avg: number, gt = 80) {
  return vi.fn(async (url: string) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b));
    if (u.includes("/simple/price")) return json({ solana: { usd: 57 } });
    if (u.includes("/pnl")) return json({ data: { attributes: { token_stats: [{ address: MINT, symbol: "WIF", decimals: 6, average_buy_price_usd: String(avg) }] } } });
    if (u.includes("/token_price/")) return json({ data: { attributes: { token_prices: { [MINT]: String(price) } } } });
    if (u.includes("/info")) return json({ data: { attributes: { gt_score: gt, mint_authority: "no", freeze_authority: "no", is_honeypot: "unknown", categories: [], gt_category_ids: [] } } });
    if (u.includes("/pools")) return json({ data: [{ id: "p", attributes: { address: "P", name: "x", reserve_in_usd: "5000000" } }] });
    return new Response("not found", { status: 404 });
  });
}

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "harvo-"));
  mkdirSync(join(root, "owners"));
  writeFileSync(join(root, "owners", "a.json"), JSON.stringify({ settings, hash: settingsHash(settings), grantSig: "sig" }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const delegated = { delegate: AGENT_ADDRESS, delegatedAmount: 500_000_000n, balance: 800_000_000n };
const opts = (over: Record<string, unknown> = {}, f = fakeFetch(0.5, 1)) => ({
  root,
  ownersDir: join(root, "owners"),
  connection: {} as never,
  cg: new CgClient("k", f as unknown as typeof fetch, async () => {}),
  agent: null,
  version: "test",
  readAccount: async () => delegated,
  ...over,
});

describe("runSlot", () => {
  it("records a skip with its reason and CoinGecko hashes when the coin is not down enough", async () => {
    const f = await runSlot(opts({ now: new Date("2026-12-14T10:00:00Z") }, fakeFetch(0.95, 1)));
    const coin = f.owners[0]!.coins[0]!;
    expect(coin.code).toBe("NOTHING_TO_DO");
    expect(coin.cg.length).toBeGreaterThanOrEqual(3);
    expect(coin.cg.every((r) => /^[0-9a-f]{64}$/.test(r.sha256))).toBe(true);
    expect(f.n).toBe(1);
    expect(verifyChain(root)).toEqual([]);
  });

  it("without an agent key it only simulates and never sends", async () => {
    const send = vi.fn();
    const prepare = vi.fn(async () => ({ ok: true as const, build: {} as never, sim: {} as never, checks: [], partial: { checks: [] } }));
    const f = await runSlot(opts({ prepare, send, now: new Date("2026-12-14T10:00:00Z") }));
    expect(f.mode).toBe("simulate");
    expect(f.owners[0]!.coins[0]!.code).toBe("WOULD_HARVEST");
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses a key that is not the published agent address", async () => {
    const send = vi.fn();
    await expect(runSlot(opts({ agent: Keypair.generate(), send }))).rejects.toThrow(/does not match/);
    expect(send).not.toHaveBeenCalled();
  });

  it("with the key, sends a transaction that passed and records the signature and the memo", async () => {
    const agent = Keypair.generate();
    const prepare = vi.fn(async () => ({ ok: true as const, build: { tx: {} } as never, sim: {} as never, checks: [], partial: { checks: [] } }));
    const send = vi.fn(async () => ({ signature: "SIG", status: "CONFIRMED" as const }));
    const memo = vi.fn(async () => "MEMOSIG");
    const connection = { getBalance: async () => 50_000_000 } as never;
    const f = await runSlot(opts({ agent, agentAddress: agent.publicKey.toBase58(), prepare, send, memo, connection, readAccount: async () => ({ ...delegated, delegate: agent.publicKey.toBase58() }), now: new Date("2026-12-14T10:00:00Z") }));
    const coin = f.owners[0]!.coins[0]!;
    expect(coin).toMatchObject({ code: "HARVESTED", tx: { signature: "SIG", status: "CONFIRMED" } });
    expect(send).toHaveBeenCalledTimes(1);
    expect(f.memoSig).toBe("MEMOSIG");
    expect(memo).toHaveBeenCalledWith(connection, agent, expect.stringMatching(/^harvo run 1 [0-9a-f]{64}$/));
    // the same coin is not harvested again the same UTC day
    const again = await runSlot(opts({ agent, agentAddress: agent.publicKey.toBase58(), prepare, send, memo, connection, readAccount: async () => ({ ...delegated, delegate: agent.publicKey.toBase58() }), now: new Date("2026-12-14T10:30:00Z") }));
    expect(again.owners[0]!.coins[0]!.code).toBe("ALREADY_TODAY");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("after a harvest landed, the next run uses the reset cost and says where it came from", async () => {
    const agent = Keypair.generate();
    const partial = { checks: [] };
    const prepare = vi.fn(async () => ({ ok: true as const, build: { tx: {} } as never, sim: {} as never, checks: [], partial }));
    const send = vi.fn(async () => ({ signature: "SIG", status: "CONFIRMED" as const }));
    const common = { agent, agentAddress: agent.publicKey.toBase58(), prepare, send, memo: vi.fn(async () => "M"), connection: { getBalance: async () => 50_000_000 } as never, readAccount: async () => ({ ...delegated, delegate: agent.publicKey.toBase58() }) };
    await runSlot(opts({ ...common, now: new Date("2026-12-14T10:00:00Z") }));
    const next = await runSlot(opts({ ...common, now: new Date("2026-12-15T10:00:00Z") }));
    const c = next.owners[0]!.coins[0]!;
    // the wallet held 800 and 500 were sold: 300 kept at the old $1.00 and 500 rebought at $0.50, over 800 coins
    expect(Number(c.numbers.avgCostUsd)).toBeCloseTo((300 + 250) / 800, 6);
    expect(c.numbers.costSource).toBe("Cost reset by the Harvo harvest in run 1 on 14 Dec 2026");
  });

  it("a harvest that was only sent and is not on chain does not reset the cost", async () => {
    const agent = Keypair.generate();
    const partial = { checks: [] };
    const prepare = vi.fn(async () => ({ ok: true as const, build: { tx: {} } as never, sim: {} as never, checks: [], partial }));
    const send = vi.fn(async () => ({ signature: "SENTONLY", status: "PENDING" as const }));
    const connection = { getBalance: async () => 50_000_000, getSignatureStatuses: async () => ({ value: [null] }) } as never;
    const common = { agent, agentAddress: agent.publicKey.toBase58(), prepare, send, memo: vi.fn(async () => "M"), connection, readAccount: async () => ({ ...delegated, delegate: agent.publicKey.toBase58() }) };
    await runSlot(opts({ ...common, now: new Date("2026-12-14T10:00:00Z") }));
    const next = await runSlot(opts({ ...common, now: new Date("2026-12-15T10:00:00Z") }));
    const c = next.owners[0]!.coins[0]!;
    expect(Number(c.numbers.avgCostUsd)).toBe(1);
    expect(c.numbers.costSource).toBe("CoinGecko wallet PnL");
  });

  it("still publishes the run when the memo cannot be sent", async () => {
    const agent = Keypair.generate();
    const memo = vi.fn(async () => { throw new Error("rpc"); });
    const f = await runSlot(opts({ agent, agentAddress: agent.publicKey.toBase58(), memo, connection: { getBalance: async () => 50_000_000 } as never, readAccount: async () => ({ ...delegated, delegate: agent.publicKey.toBase58() }) }, fakeFetch(0.95, 1)));
    expect(f.memoSig).toBeNull();
    expect(readIndex(root).runs).toHaveLength(1);
  });

  it("never sends when the checks fail and says which one", async () => {
    const send = vi.fn();
    const prepare = vi.fn(async () => ({ ok: false as const, code: "SIM_FAILED:owner_sol" as const, partial: {} }));
    const f = await runSlot(opts({ prepare, send, now: new Date("2026-12-14T10:00:00Z") }));
    expect(f.owners[0]!.coins[0]!.code).toBe("SIM_FAILED:owner_sol");
    expect(f.owners[0]!.coins[0]!.sentence).toContain("owner_sol");
    expect(send).not.toHaveBeenCalled();
  });

  it("turns an RPC failure into a recorded outcome instead of stopping the run", async () => {
    const f = await runSlot(opts({ readAccount: async () => { throw new Error("rpc down"); } }));
    expect(f.owners[0]!.coins[0]!.code).toBe("FAILED_RPC");
    expect(f.n).toBe(1);
  });

  it("records DELEGATE_REPLACED when another app took the permission", async () => {
    const f = await runSlot(opts({ readAccount: async () => ({ ...delegated, delegate: "SomeoneElse" }) }));
    expect(f.owners[0]!.coins[0]!.code).toBe("DELEGATE_REPLACED");
  });

  it("fails closed when CoinGecko's token check cannot be read", async () => {
    const f = await runSlot(opts({}, fakeFetch(0.5, 1, 5)));
    expect(f.owners[0]!.coins[0]!.code).toBe("SAFETY_CHECK");
  });

  it("chains runs and the chain verifies; tampering is caught", async () => {
    await runSlot(opts({ now: new Date("2026-12-14T10:00:00Z") }, fakeFetch(0.95, 1)));
    await runSlot(opts({ now: new Date("2026-12-14T10:30:00Z") }, fakeFetch(0.95, 1)));
    const idx = readIndex(root);
    expect(idx.runs.map((r) => r.n)).toEqual([1, 2]);
    expect(verifyChain(root)).toEqual([]);
    const p = join(root, idx.runs[0]!.file);
    writeFileSync(p, readFileSync(p, "utf8").replace("NOTHING_TO_DO", "HARVESTED"));
    expect(verifyChain(root).length).toBeGreaterThan(0);
  });

  it("simulated runs never count as harvests", async () => {
    const prepare = vi.fn(async () => ({ ok: true as const, build: { tx: {} } as never, sim: {} as never, checks: [], partial: { checks: [] } }));
    const first = await runSlot(opts({ prepare, now: new Date("2026-12-14T10:00:00Z") }));
    expect(first.owners[0]!.coins[0]!.code).toBe("WOULD_HARVEST");
    // simulated runs do not count as harvests
    const second = await runSlot(opts({ prepare, now: new Date("2026-12-14T10:30:00Z") }));
    expect(second.owners[0]!.coins[0]!.code).toBe("WOULD_HARVEST");
    expect(coinHistory(root, OWNER, MINT)).toHaveLength(2);
  });

  it("stats only counts what the files say", async () => {
    await runSlot(opts({ now: new Date("2026-12-14T10:00:00Z") }, fakeFetch(0.95, 1)));
    expect(stats(root)).toMatchObject({ slotsRun: 1, harvests: 0, missed: 0, lossBookedUsd: 0 });
  });

  it("rejects an owner file whose settings were edited", async () => {
    const p = join(root, "owners", "a.json");
    const j = JSON.parse(readFileSync(p, "utf8"));
    j.settings.thresholdPct = 1;
    writeFileSync(p, JSON.stringify(j));
    const f = await runSlot(opts({}));
    expect(f.alerts?.[0]).toMatch(/owner files rejected/);
    expect(f.owners).toEqual([]);
  });
});

describe("several watched coins", () => {
  const MINT2 = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  const two: Settings = { ...settings, coins: [...settings.coins, { mint: MINT2, symbol: "BONK", decimals: 5, ata: "11111111111111111111111111111113", budget: "1000000000", pack: "same" }] };
  const twoFetch = () => vi.fn(async (url: string) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b));
    if (u.includes("/simple/price")) return json({ solana: { usd: 57 } });
    if (u.includes("/pnl")) return json({ data: { attributes: { token_stats: [MINT, MINT2].map((address) => ({ address, decimals: 6, average_buy_price_usd: "1" })) } } });
    if (u.includes("/token_price/")) return json({ data: { attributes: { token_prices: { [MINT]: "0.5", [MINT2]: "0.5" } } } });
    if (u.includes("/info")) return json({ data: { attributes: { gt_score: 80, mint_authority: "no", freeze_authority: "no", is_honeypot: "unknown", categories: [], gt_category_ids: [] } } });
    if (u.includes("/pools")) return json({ data: [{ id: "p", attributes: { address: "P", name: "x", reserve_in_usd: "5000000" } }] });
    return new Response("not found", { status: 404 });
  });

  it("checks every coin on its own: one that is stopped does not hide the next that passes", async () => {
    writeFileSync(join(root, "owners", "a.json"), JSON.stringify({ settings: two, hash: settingsHash(two), grantSig: "sig" }));
    const agent = Keypair.generate();
    const prepare = vi.fn(async (r: { coin: { symbol: string } }) =>
      r.coin.symbol === "WIF"
        ? { ok: false as const, code: "PRICE_GAP" as const, partial: {} }
        : { ok: true as const, build: { tx: {} } as never, sim: {} as never, checks: [], partial: { checks: [] } });
    const send = vi.fn(async () => ({ signature: "SIG", status: "CONFIRMED" as const }));
    const f = await runSlot(opts({
      agent, agentAddress: agent.publicKey.toBase58(), prepare, send, memo: async () => "M",
      connection: { getBalance: async () => 50_000_000 } as never,
      readAccount: async () => ({ ...delegated, delegate: agent.publicKey.toBase58() }),
      now: new Date("2026-12-14T10:00:00Z"),
    }, twoFetch()));
    expect(f.owners[0]!.coins.map((c) => [c.symbol, c.code])).toEqual([["WIF", "PRICE_GAP"], ["BONK", "HARVESTED"]]);
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("watchdog", () => {
  it("does nothing while runs are fresh", async () => {
    await runSlot(opts({ now: new Date("2026-12-14T10:00:00Z") }, fakeFetch(0.95, 1)));
    const restart = vi.fn();
    const r = await watchdog({ root, version: "t", connection: {} as never, agent: null, now: new Date("2026-12-14T10:20:00Z"), restart });
    expect(r.missed).toBeNull();
    expect(restart).not.toHaveBeenCalled();
  });

  it("records MISSED and restarts only the runner when the last run is too old", async () => {
    await runSlot(opts({ now: new Date("2026-12-14T10:00:00Z") }, fakeFetch(0.95, 1)));
    const restart = vi.fn();
    const r = await watchdog({ root, version: "t", connection: {} as never, agent: null, now: new Date("2026-12-14T11:00:00Z"), restart });
    expect(r.missed?.alerts?.[0]).toBe("MISSED");
    expect(restart).toHaveBeenCalledTimes(1);
    expect(stats(root).missed).toBe(1);
    expect(verifyChain(root)).toEqual([]);
  });
});

describe("average cost fallback", () => {
  function tradesFetch(price: number) {
    const base = fakeFetch(price, 1);
    return vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/pnl")) return new Response(JSON.stringify({ data: { attributes: { token_stats: [] } } }));
      if (u.includes("/trades")) {
        const row = (t: string, from: string, to: string, fa: string, ta: string, pf: string, pt: string) => ({ attributes: { block_timestamp: t, tx_hash: "tx" + t, from_token_address: from, to_token_address: to, from_token_amount: fa, to_token_amount: ta, price_from_in_usd: pf, price_to_in_usd: pt } });
        return new Response(JSON.stringify({ data: [row("2026-12-01T00:00:00Z", "USDC", MINT, "800", "800", "1", "1")] }));
      }
      return base(u);
    });
  }

  it("uses wallet trades when PnL is empty, says so, and cites the response", async () => {
    const f = await runSlot(opts({ now: new Date("2026-12-14T10:00:00Z") }, tradesFetch(0.95)));
    const coin = f.owners[0]!.coins[0]!;
    expect(coin.numbers.costSource).toBe("CoinGecko wallet trades + Harvo records");
    expect(coin.numbers.avgCostUsd).toBeCloseTo(1, 9);
    expect(coin.cg.some((r) => r.endpoint.includes("/trades"))).toBe(true);
    expect(coin.code).toBe("NOTHING_TO_DO");
  });

  it("keeps PnL as the first choice when it has the coin", async () => {
    const f = await runSlot(opts({ now: new Date("2026-12-14T10:00:00Z") }, fakeFetch(0.95, 1)));
    expect(f.owners[0]!.coins[0]!.numbers.costSource).toBe("CoinGecko wallet PnL");
  });

  it("stays COST_UNKNOWN when the trades do not explain the holding", async () => {
    const f = await runSlot(opts({ readAccount: async () => ({ ...delegated, balance: 50_000_000n }) }, tradesFetch(0.5)));
    expect(f.owners[0]!.coins[0]!.code).toBe("COST_UNKNOWN");
  });
});

describe("31-day pack", () => {
  const wait = { ...settings, coins: [{ ...settings.coins[0]!, pack: "wait31" as const }] };
  const agent = Keypair.generate();
  const agentAddr = agent.publicKey.toBase58();
  const connection = { getBalance: async () => 50_000_000 } as never;
  const state = (over = {}) => async () => ({ delegate: agentAddr, delegatedAmount: 500_000_000n, balance: 800_000_000n, ...over });
  const harvestOk = vi.fn(async () => ({ ok: true as const, build: { tx: {} } as never, sim: {} as never, checks: [], partial: { checks: [], before: { ownerUnits: "800000000", ownerDestUnits: "0" }, after: { ownerUnits: "300000000", ownerDestUnits: "250000000" } } }));
  const rebuyOk = vi.fn(async () => ({ ok: true as const, build: { tx: {} } as never, sim: {} as never, checks: [], partial: { checks: [] } }));
  const send = vi.fn(async () => ({ signature: "SIGX", status: "CONFIRMED" as const }));

  beforeEach(() => {
    writeFileSync(join(root, "owners", "a.json"), JSON.stringify({ settings: wait, hash: settingsHash(wait), grantSig: "sig" }));
    harvestOk.mockClear(); rebuyOk.mockClear(); send.mockClear();
  });
  const slot = (iso: string, over: Record<string, unknown> = {}) =>
    runSlot(opts({ agent, agentAddress: agentAddr, connection, prepare: harvestOk, prepareRebuy: rebuyOk, send, memo: async () => "M", readAccount: state(), now: new Date(iso), ...over }));

  it("sells now, schedules the buy back for 31 days later, then buys back when due", async () => {
    const first = await slot("2026-12-14T10:00:00Z");
    const c1 = first.owners[0]!.coins[0]!;
    expect(c1.code).toBe("HARVESTED");
    expect(c1.numbers.rebuyUsdcRaw).toBe("250000000");
    expect(c1.numbers.rebuyDueAt).toBe("2027-01-14T10:00:00.000Z");

    const waiting = await slot("2026-12-20T10:00:00Z");
    expect(waiting.owners[0]!.coins[0]!.code).toBe("REBUY_SCHEDULED");
    expect(rebuyOk).not.toHaveBeenCalled();

    const due = await slot("2027-01-14T10:30:00Z");
    expect(due.owners[0]!.coins[0]!.code).toBe("REBOUGHT");
    expect(rebuyOk).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);

    const after = await slot("2027-01-15T10:00:00Z");
    expect(after.owners[0]!.coins[0]!.code).not.toBe("REBOUGHT");
    expect(rebuyOk).toHaveBeenCalledTimes(1);
  });

  it("does not send the buy back when the USDC permission is missing", async () => {
    await slot("2026-12-14T10:00:00Z");
    const r = await slot("2027-01-15T10:00:00Z", { readAccount: state({ delegate: null }) });
    expect(r.owners[0]!.coins[0]!.code).toBe("REBUY_BLOCKED");
    expect(rebuyOk).not.toHaveBeenCalled();
  });
});

describe("daily note", () => {
  it("is written once, in the first slot at or after 09:00 UTC, and is part of the hashed record", async () => {
    const writeNote = vi.fn(async (facts: { text: string }[]) => ({ text: facts.map((f) => f.text).join(" "), source: "template" as const }));
    const early = await runSlot(opts({ writeNote, now: new Date("2026-12-14T08:30:00Z") }, fakeFetch(0.95, 1)));
    expect(early.note).toBeUndefined();
    const first = await runSlot(opts({ writeNote, now: new Date("2026-12-14T09:00:00Z") }, fakeFetch(0.95, 1)));
    expect(first.note?.text).toContain("I checked");
    const again = await runSlot(opts({ writeNote, now: new Date("2026-12-14T09:30:00Z") }, fakeFetch(0.95, 1)));
    expect(again.note).toBeUndefined();
    expect(writeNote).toHaveBeenCalledTimes(1);
    expect(verifyChain(root)).toEqual([]);
  });
});

describe("grant scan", () => {
  it("says 1 wallet and 2 wallets, never wallet(s)", async () => {
    const one = await runSlot(opts({ scan: async () => ({ found: ["a"] }), now: new Date("2026-12-14T10:00:00Z") }, fakeFetch(0.95, 1)));
    expect(one.alerts).toContain("new permission read from the chain for 1 wallet");
    const two = await runSlot(opts({ scan: async () => ({ found: ["a", "b"] }), now: new Date("2026-12-14T10:30:00Z") }, fakeFetch(0.95, 1)));
    expect(two.alerts).toContain("new permission read from the chain for 2 wallets");
  });
  it("a failing scan is reported in the run and does not stop it", async () => {
    const f = await runSlot(opts({ scan: async () => { throw new Error("rpc down"); } }, fakeFetch(0.95, 1)));
    expect(f.alerts?.[0]).toMatch(/grant scan failed/);
    expect(f.owners[0]!.coins[0]!.code).toBe("NOTHING_TO_DO");
  });
});

describe("average cost from the chain", () => {
  const OWNER_KEY = new PublicKey(OWNER);
  const swapTx = {
    blockTime: 1_797_000_000,
    meta: {
      err: null, fee: 5000, preBalances: [1_000_000_000], postBalances: [1_000_000_000 - 5000 - 16_000_000],
      preTokenBalances: [], postTokenBalances: [{ accountIndex: 5, mint: MINT, owner: OWNER, uiTokenAmount: { amount: "800000000", decimals: 6, uiAmountString: "800" } }],
    },
    transaction: { signatures: ["SWAP"], message: { accountKeys: [{ pubkey: OWNER_KEY }] } },
  };
  const connection = { getBalance: async () => 50_000_000, getSignaturesForAddress: async () => [{ signature: "SWAP", err: null }], getParsedTransaction: async () => swapTx } as never;
  const emptyFetch = () => {
    const base = fakeFetch(0.95, 1);
    return vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/pnl")) return new Response(JSON.stringify({ data: { attributes: { token_stats: [] } } }));
      if (u.includes("/trades")) return new Response(JSON.stringify({ data: [] }));
      if (u.includes("market_chart/range")) return new Response(JSON.stringify({ prices: [[1_797_000_000_000, 50]] }));
      return base(u);
    });
  };

  it("uses the wallet's own swaps from the chain when neither PnL nor CoinGecko trades know the coin", async () => {
    const f = await runSlot(opts({ connection, now: new Date("2026-12-14T10:00:00Z") }, emptyFetch()));
    const c = f.owners[0]!.coins[0]!;
    expect(c.numbers.costSource).toBe("Solana transactions, priced by CoinGecko");
    // 0.016 SOL at $50 for 800 units
    expect(c.numbers.avgCostUsd).toBeCloseTo(0.001, 9);
    expect(c.cg.some((r) => r.endpoint.includes("market_chart"))).toBe(true);
  });

  it("stays COST_UNKNOWN when the chain does not explain the holding", async () => {
    const f = await runSlot(opts({ connection, readAccount: async () => ({ ...delegated, balance: 50_000_000n }) }, emptyFetch()));
    expect(f.owners[0]!.coins[0]!.code).toBe("COST_UNKNOWN");
  });
});

describe("reason in the record", () => {
  it("every coin gets a reason that is part of the hashed record, and the outcome does not depend on it", async () => {
    const plain = await runSlot(opts({ now: new Date("2026-12-14T10:00:00Z") }, fakeFetch(0.5, 1)));
    const withModel = await runSlot(opts({ now: new Date("2026-12-14T10:30:00Z"), explain: async (c: { code: string }) => ({ text: `The coin ended as ${c.code}.`, source: "model" as const, model: "x/y:free" }) }, fakeFetch(0.5, 1)));
    const a = plain.owners[0]!.coins[0]!;
    const b = withModel.owners[0]!.coins[0]!;
    expect(a.reason?.source).toBe("template");
    expect(b.reason?.source).toBe("model");
    expect({ code: b.code, sentence: b.sentence, numbers: b.numbers }).toEqual({ code: a.code, sentence: a.sentence, numbers: a.numbers });
    expect(withModel.hash).not.toBe(plain.hash);
    expect(verifyChain(root)).toEqual([]);
  });
  it("changing the reason afterwards breaks the chain", async () => {
    const f = await runSlot(opts({ now: new Date("2026-12-14T10:00:00Z") }, fakeFetch(0.5, 1)));
    const file = join(root, readIndex(root).runs[0]!.file);
    const j = JSON.parse(readFileSync(file, "utf8"));
    j.owners[0].coins[0].reason.text = "edited";
    writeFileSync(file, JSON.stringify(j));
    expect(f.owners[0]!.coins[0]!.reason).toBeDefined();
    expect(verifyChain(root).length).toBeGreaterThan(0);
  });
  it("a failing explainer falls back to the template and the run still records", async () => {
    const f = await runSlot(opts({ explain: async () => { throw new Error("down"); } }, fakeFetch(0.5, 1)));
    expect(f.owners[0]!.coins[0]!.reason?.source).toBe("template");
  });
});

describe("stats", () => {
  it("counts a run anchored by a repair, and keeps a test harvest apart from real ones", async () => {
    const { recordRun } = await import("../agent/record.js");
    const base = { version: "t", mode: "live" as const, durationMs: 1, owners: [{ owner: "O", settingsHash: "h", coins: [{ mint: "M", symbol: "X", code: "HARVESTED" as const, sentence: "", numbers: { note: "test harvest, no loss booked", lossUsd: 0 }, cg: [] }] }] };
    await recordRun(root, { ...base, slot: "2026-12-14T10:00:00Z" });
    await recordRun(root, { ...base, slot: "2026-12-14T10:30:00Z", owners: [{ owner: "O", settingsHash: "h", coins: [{ ...base.owners[0]!.coins[0]!, numbers: { lossUsd: 5.5 } }] }] }, async () => "SIG");
    const first = readIndex(root).runs[0]!;
    await recordRun(root, { ...base, slot: "2026-12-14T11:00:00Z", owners: [], memoRepairs: [{ n: 1, hash: first.hash, sig: "FIX" }] }, async () => "SIG3");
    expect(stats(root)).toMatchObject({ harvests: 1, testHarvests: 1, runs: 3, receipts: 3 });
  });
});

describe("a run started by a new permission", () => {
  const scan = async () => ({ found: [OWNER], checked: 1 });
  it("says so, and leaves the sample wallets to the timer", async () => {
    const watch = vi.fn();
    const f = await runSlot(opts({ scan, watch, now: new Date("2026-12-14T10:10:00Z") }));
    expect(f.trigger).toBe("signed");
    expect(watch).not.toHaveBeenCalled();
    expect(f.owners[0]!.owner).toBe(OWNER);
    expect(verifyChain(root)).toEqual([]);
  });
  it("a timer run that finds one is still a timer run", async () => {
    const f = await runSlot(opts({ scan, now: new Date("2026-12-14T10:00:03Z") }));
    expect(f.trigger).toBeUndefined();
  });
  it("two runs in the same minute keep both files and an intact chain", async () => {
    await runSlot(opts({ now: new Date("2026-12-14T10:10:05Z") }));
    await runSlot(opts({ now: new Date("2026-12-14T10:10:45Z") }));
    expect(readIndex(root).runs.map((r) => r.file)).toEqual(["runs/2026-12-14/1010.json", "runs/2026-12-14/1010-2.json"]);
    expect(verifyChain(root)).toEqual([]);
  });
});

describe("a coin whose authorities CoinGecko does not know", () => {
  const TOKENS = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  const chain = (mintAuthority: string | null) => ({ getParsedAccountInfo: async () => ({ value: { owner: { toBase58: () => TOKENS }, data: { parsed: { info: { mintAuthority, freezeAuthority: null } } } } }) }) as never;
  const unknown = (async (...a: [string]) => {
    const r = await (fakeFetch(0.5, 1) as unknown as (...x: [string]) => Promise<Response>)(...a);
    return new Response((await r.text()).replace(/"(mint_authority|freeze_authority)":"no"/g, '"$1":null'));
  }) as never;
  const prepare = async () => ({ ok: true as const, build: {} as never, sim: {} as never, checks: [], partial: { checks: [] } });
  it("is judged by its mint", async () => {
    const good = await runSlot(opts({ prepare, connection: chain(null), now: new Date("2026-12-14T10:00:00Z") }, unknown));
    expect(good.owners[0]!.coins[0]!).toMatchObject({ code: "WOULD_HARVEST", numbers: { authoritySource: "Solana mint account" } });
    const bad = await runSlot(opts({ prepare, connection: chain("Issuer"), now: new Date("2026-12-14T10:30:00Z") }, unknown));
    expect(bad.owners[0]!.coins[0]!.code).toBe("SAFETY_CHECK");
  });
});
