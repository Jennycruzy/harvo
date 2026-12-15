import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CgClient } from "../agent/cg.js";
import { exportRows } from "../agent/export.js";
import { settingsHash } from "../agent/hash.js";
import { AGENT_ADDRESS } from "../agent/constants.js";
import { ownWork } from "../agent/ownwork.js";
import { readAllRuns, readIndex, stats, verifyChain } from "../agent/record.js";
import { runSlot } from "../agent/run.js";
import { watchedLine, watchSamples, type Watched } from "../agent/watch.js";
import type { DryRunResult } from "../agent/dryrun.js";
import type { Settings } from "../agent/types.js";

const wallets = [
  { label: "Sample wallet 1", address: "WalletOne" },
  { label: "Sample wallet 2", address: "WalletTwo" },
  { label: "Sample wallet 3", address: "WalletThree" },
];
const passing = (symbol: string, lossUsd: number) => ({ canHarvest: true, picked: { symbol }, outcome: { code: "WOULD_HARVEST", numbers: { lossUsd } }, harvest: { checks: [{ name: "a", pass: true }, { name: "b", pass: true }] } }) as unknown as DryRunResult;
const failing = { canHarvest: false, picked: { symbol: "X" }, outcome: { code: "PRICE_GAP", numbers: { lossUsd: 99 } }, harvest: { checks: [{ name: "a", pass: false }] } } as unknown as DryRunResult;

describe("watchSamples", () => {
  it("sums only the simulations that pass every check", async () => {
    const results: Record<string, DryRunResult> = { WalletOne: passing("Bonk", 7000.5), WalletTwo: failing, WalletThree: passing("PYTH", 4000.25) };
    const w = await watchSamples({ wallets, dry: async (a) => results[a]!, budgetMs: 1000, now: new Date("2026-12-15T12:00:00Z") });
    expect(w.simulated).toBe(true);
    expect(w.wouldBookUsd).toBe(11000.75);
    expect(w.coins).toBe(2);
    expect(w.skipped).toBeUndefined();
    expect(w.wallets.map((x) => x.passed)).toEqual([true, false, true]);
    expect(w.wallets[1]!.wouldBookUsd).toBe(0);
  });
  it("skips a slow wallet at the budget and says so", async () => {
    vi.useFakeTimers();
    const p = watchSamples({ wallets, dry: (a) => (a === "WalletTwo" ? new Promise(() => {}) : Promise.resolve(passing("Bonk", 10))), budgetMs: 5000 });
    await vi.advanceTimersByTimeAsync(5001);
    const w = await p;
    vi.useRealTimers();
    expect(w.coins).toBe(2);
    expect(w.wallets[1]!.code).toBeNull();
    expect(w.skipped).toMatch(/slow, so not every sample wallet was read/);
    expect(watchedLine(w)).toMatch(/Watching 3 public wallets: today the same checks would book \$20\.00 across 2 coins \(simulated, nothing sent\)\. CoinGecko or the RPC was slow/);
  });
  it("reports a wallet that errors as not read", async () => {
    const w = await watchSamples({ wallets: wallets.slice(0, 1), dry: async () => { throw new Error("rpc down"); }, budgetMs: 1000 });
    expect(w.coins).toBe(0);
    expect(w.skipped).toBeDefined();
    expect(watchedLine(w)).toContain("Watching 1 public wallet:");
  });
});

const OWNER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const settings: Settings = { owner: OWNER, coins: [{ mint: MINT, symbol: "WIF", decimals: 6, ata: "11111111111111111111111111111112", budget: "1000000000", pack: "same" }], thresholdPct: 10, minLossUsd: 1, maxCostPct: 1, country: "US" };
const fetchOk = vi.fn(async (url: string) => {
  const u = String(url);
  const json = (b: unknown) => new Response(JSON.stringify(b));
  if (u.includes("/simple/price")) return json({ solana: { usd: 57 } });
  if (u.includes("/pnl")) return json({ data: { attributes: { token_stats: [{ address: MINT, symbol: "WIF", decimals: 6, average_buy_price_usd: "1" }] } } });
  if (u.includes("/token_price/")) return json({ data: { attributes: { token_prices: { [MINT]: "0.95" } } } });
  if (u.includes("/info")) return json({ data: { attributes: { gt_score: 80, mint_authority: "no", freeze_authority: "no", is_honeypot: "unknown", categories: [], gt_category_ids: [] } } });
  if (u.includes("/pools")) return json({ data: [{ id: "p", attributes: { address: "P", name: "x", reserve_in_usd: "5000000" } }] });
  return new Response("not found", { status: 404 });
});

describe("watched numbers stay out of the real counts", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harvo-watch-"));
    mkdirSync(join(root, "owners"));
    writeFileSync(join(root, "owners", "a.json"), JSON.stringify({ settings, hash: settingsHash(settings), grantSig: "sig" }));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const big: Watched = { simulated: true, at: "2026-12-14T10:00:00.000Z", wallets: [], wouldBookUsd: 99999.99, coins: 3 };
  const run = (watch?: () => Promise<Watched>) =>
    runSlot({ root, ownersDir: join(root, "owners"), connection: {} as never, cg: new CgClient("k", fetchOk as unknown as typeof fetch, async () => {}), agent: null, version: "test", readAccount: async () => ({ delegate: AGENT_ADDRESS, delegatedAmount: 500_000_000n, balance: 800_000_000n }), now: new Date("2026-12-14T10:00:00Z"), ...(watch ? { watch } : {}) });

  it("stores the watched field in the run file and the chain still verifies", async () => {
    const f = await run(async () => big);
    expect(f.watched?.wouldBookUsd).toBe(99999.99);
    expect(verifyChain(root)).toEqual([]);
  });
  it("never enters harvest counts, loss booked, the index, the CSV or the own-work line", async () => {
    const f = await run(async () => big);
    const s = stats(root);
    expect(s.harvests).toBe(0);
    expect(s.lossBookedUsd).toBe(0);
    expect(readIndex(root).runs.every((e) => e.harvested === 0 && e.lossUsd === 0)).toBe(true);
    expect(JSON.stringify(exportRows(readAllRuns(root), OWNER, { [MINT]: 6 }))).not.toMatch(/99999|watched/);
    expect(ownWork([f], {}).coins).toEqual([]);
  });
  it("a watch that throws leaves the run intact and says so", async () => {
    const f = await run(async () => { throw new Error("boom"); });
    expect(f.watched).toBeUndefined();
    expect(f.alerts).toContain("sample wallets could not be watched");
    expect(f.owners).toHaveLength(1);
  });
  it("a run without a watch has no watched field, so older runs verify as before", async () => {
    const f = await run();
    expect("watched" in f).toBe(false);
  });
});
