import { PublicKey } from "@solana/web3.js";
import { beforeAll, describe, expect, it } from "vitest";
import { ata, buildHarvest, tokenProgramFor } from "../../agent/build.js";
import { allPass, runChecks } from "../../agent/checks.js";
import { AGENT_ADDRESS } from "../../agent/constants.js";
import { CgClient } from "../../agent/cg.js";
import { connection } from "../../agent/rpc.js";
import { simulate, type SimOutcome } from "../../agent/sim.js";
import type { HarvestBuild } from "../../agent/build.js";
import type { Pack } from "../../agent/types.js";

const enabled = Boolean(process.env.CG_API_KEY && (process.env.SOLANA_RPC_URL || process.env.HELIUS_API_KEY));
const coins = [
  { symbol: "WIF", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", decimals: 6 },
  { symbol: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", decimals: 5 },
  { symbol: "POPCAT", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", decimals: 9 },
];

const SYSTEM = new PublicKey("11111111111111111111111111111111");
const agent = new PublicKey(AGENT_ADDRESS);

describe.skipIf(!enabled)("mainnet simulation, nothing is sent", () => {
  const c = enabled ? connection() : (undefined as never);
  const cg = enabled ? new CgClient(process.env.CG_API_KEY!) : (undefined as never);
  const owners = new Map<string, string>();
  const prices = new Map<string, number>();

  beforeAll(async () => {
    const mints = coins.map((x) => x.mint);
    const p = await cg.tokenPrices(mints);
    for (const m of mints) prices.set(m, Number(p.json.data.attributes.token_prices[m]));
    for (const coin of coins) {
      const res = await fetch(`https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${coin.mint}/top_holders?holders=20`, {
        headers: { "x-cg-pro-api-key": process.env.CG_API_KEY! },
      });
      const j = (await res.json()) as { data: { attributes: { holders: Array<{ address: string }> } } };
      const mint = new PublicKey(coin.mint);
      for (const h of j.data.attributes.holders) {
        const info = await c.getAccountInfo(new PublicKey(h.address));
        if (!info?.owner.equals(SYSTEM)) continue;
        const bal = await c.getTokenAccountBalance(ata(mint, new PublicKey(h.address), await tokenProgramFor(c, mint))).catch(() => null);
        if (bal && BigInt(bal.value.amount) > 0n) {
          owners.set(coin.mint, h.address);
          break;
        }
      }
    }
  });

  async function run(coin: (typeof coins)[number], pack: Pack, opts: { control?: boolean; delegate?: PublicKey; twin?: string } = {}) {
    const owner = new PublicKey(owners.get(coin.mint)!);
    const mint = new PublicKey(coin.mint);
    const tokenProgram = await tokenProgramFor(c, mint);
    const amountRaw = BigInt(Math.floor((4 / prices.get(coin.mint)!) * 10 ** coin.decimals));
    const build: HarvestBuild = await buildHarvest({
      connection: c, agent, owner, mint, decimals: coin.decimals, tokenProgram, amountRaw, pack,
      twinMint: opts.twin ? new PublicKey(opts.twin) : undefined,
      slippageBps: 50, withApprove: !opts.control, approveDelegate: opts.delegate, memo: "harvo simulation test",
    });
    const a = build.accounts;
    const sim: SimOutcome = await simulate(c, build, [owner, agent, a.ownerCoinAta, a.ownerDestAta, a.agentCoinAta, a.agentWsolAta].map((k) => k.toBase58()));
    const checks = runChecks({
      simErr: sim.err, pre: sim.pre, post: sim.post, ixs: sim.ixs, signers: sim.signers,
      owner: owner.toBase58(), agent: AGENT_ADDRESS,
      ownerSrcAta: a.ownerCoinAta.toBase58(), ownerDestAta: a.ownerDestAta.toBase58(),
      agentCoinAta: a.agentCoinAta.toBase58(), agentWsolAta: a.agentWsolAta.toBase58(),
      amountRaw, pack, soldValueUsd: 4, receivedValueUsd: pack === "same" ? null : 4,
      withApprove: !opts.control, destAtaCreated: pack !== "same" && !sim.pre.get(a.ownerDestAta.toBase58()),
    });
    return { build, sim, checks };
  }

  // Live markets move. Either every check passes, or the only failing check is the market one (the
  // round trip returned less than 99% today) and the result is "blocked, nothing sent". Any other
  // failure is a real fault and fails the test.
  const MARKET_CHECKS = ["return"];
  function expectPassedOrBlockedByMarket(label: string, checks: ReturnType<typeof runChecks>) {
    const failed = checks.filter((x) => !x.pass);
    const other = failed.filter((x) => !MARKET_CHECKS.includes(x.name));
    expect(other).toEqual([]);
    if (failed.length === 0) {
      expect(allPass(checks)).toBe(true);
      console.log(`${label}: every check passed`);
    } else {
      expect(allPass(checks)).toBe(false); // the agent would send nothing
      console.log(`${label}: blocked, nothing sent (market check failed: ${failed.map((x) => `${x.name}: ${x.detail}`).join("; ")})`);
    }
  }

  for (const coin of coins) {
    it(`${coin.symbol}: sell and buy back in one transaction passes every check, or is blocked by the market check`, async () => {
      const r = await run(coin, "same");
      expect(r.sim.err).toBeNull();
      expect(r.build.bytes).toBeLessThanOrEqual(1232);
      expectPassedOrBlockedByMarket(coin.symbol, r.checks);
    });

    it(`${coin.symbol}: without the owner's permission the same transaction fails`, async () => {
      const r = await run(coin, "same", { control: true });
      expect(r.sim.err).not.toBeNull();
      expect(r.sim.logs.join("\n")).toContain("owner does not match");
      expect(allPass(r.checks)).toBe(false);
    });
  }

  it("a permission given to another address does not let the agent move the coin", async () => {
    const r = await run(coins[0]!, "same", { delegate: new PublicKey("11111111111111111111111111111112") });
    expect(r.sim.err).not.toBeNull();
    expect(allPass(r.checks)).toBe(false);
  });

  it("twin pack: sells one coin and buys another into the owner's account", async () => {
    const r = await run(coins[0]!, "twin", { twin: coins[1]!.mint });
    expect(r.sim.err).toBeNull();
    expectPassedOrBlockedByMarket("twin pack", r.checks);
  });

  it("31-day pack: sells into USDC in the owner's account", async () => {
    const r = await run(coins[1]!, "wait31");
    expect(r.sim.err).toBeNull();
    expectPassedOrBlockedByMarket("31-day pack", r.checks);
  });
});
