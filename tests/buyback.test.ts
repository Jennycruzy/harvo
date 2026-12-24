import { Keypair, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { readBurn, type ParsedTx } from "../agent/burns.js";
import { BUYBACK, BUYBACK_MEMO, coinsFor, priceProblem, runBuyback, simProblem, spendFrom, splitProblem, walletProblem, type SimResult } from "../agent/buyback.js";
import { AGENT_ADDRESS, HARVO_CREATOR, HARVO_MINT } from "../agent/constants.js";
import { decodeSplit, poolAddress } from "../agent/pumpfees.js";

const SOL = 1_000_000_000n;

describe("what a buyback spends", () => {
  it("keeps the reserve, waits for enough, and stops at the cap", () => {
    expect([0n, SOL / 50n, SOL / 20n, (SOL * 7n) / 100n - 1n].map((b) => spendFrom(b))).toEqual([0n, 0n, 0n, 0n]);
    expect(spendFrom((SOL * 7n) / 100n)).toBe(SOL / 20n);
    expect(spendFrom(SOL / 5n)).toBe(SOL / 5n - BUYBACK.reserve);
    expect(spendFrom(50n * SOL)).toBe(SOL / 2n);
  });
  it("can be held to less for one run, never to more", () => {
    expect(spendFrom(SOL, SOL / 20n)).toBe(SOL / 20n);
    expect(spendFrom(50n * SOL, 10n * SOL)).toBe(SOL / 2n);
    expect([0n, -1n].map((x) => spendFrom(SOL, x))).toEqual([0n, 0n]);
  });
  const pool = { coinReserve: 200_000_000_000_000n, solReserve: 95n * SOL };
  it("asks for coins the SOL surely covers, fees and a small price move included", () => {
    const max = SOL / 4n;
    const coins = coinsFor(max, pool);
    // What the pool charges for them before fees, rounded up, plus 1.25% of fees.
    const net = (pool.solReserve * coins) / (pool.coinReserve - coins) + 1n;
    expect(Number(net) * 1.0125).toBeLessThan(Number(max));
    expect(Number(net) * 1.0125).toBeGreaterThan(Number(max) * 0.99);
    expect(coinsFor(max, { coinReserve: 1n, solReserve: 0n })).toBe(0n);
  });
  it("refuses a dear buy, a price far above CoinGecko's, and a missing price", () => {
    const usd = (95 * 60) / 200_000_000;
    const check = (max: bigint, p = pool, sol = 60, coin = usd) => priceProblem(max, coinsFor(max, p), p, sol, coin);
    expect(check(SOL / 4n)).toBeNull();
    expect(check(SOL / 2n)).toBeNull();
    expect(check(SOL / 2n, { coinReserve: pool.coinReserve / 10n, solReserve: pool.solReserve / 10n })).toMatch(/against the pool/);
    expect(check(SOL / 4n, pool, 60, usd / 1.1)).toMatch(/above CoinGecko/);
    expect(check(SOL / 4n, pool, 60, NaN)).toMatch(/no price/);
    expect(check(SOL / 4n, pool, 0)).toMatch(/no price/);
    expect(priceProblem(SOL, 0n, pool, 60, usd)).toMatch(/nothing/);
  });
});

describe("what a simulated buyback must show", () => {
  const ok: SimResult = { err: null, supplyBefore: 1000n, supplyAfter: 900n, solBefore: SOL, solAfter: SOL - SOL / 4n - 2_100_000n, signers: ["W"] };
  const check = (o: Partial<SimResult>) => simProblem({ ...ok, ...o }, "W", SOL / 4n, 100n);
  it("passes only when all the coins burn and the wallet pays what was planned", () => {
    expect(check({})).toBeNull();
    expect(check({ err: "x" })).toMatch(/failed/);
    expect(check({ supplyAfter: 901n })).toMatch(/supply/);
    expect(check({ solAfter: SOL / 2n })).toMatch(/more than planned/);
    expect(check({ signers: ["W", "X"] })).toMatch(/signer/);
  });
});

describe("the buyback's own wallet", () => {
  it("never runs on the creator's or the agent's wallet, since it spends all it holds", async () => {
    expect(walletProblem(HARVO_CREATOR)).not.toBeNull();
    expect(walletProblem(AGENT_ADDRESS)).not.toBeNull();
    expect(walletProblem(Keypair.generate().publicKey.toBase58())).toBeNull();
    await expect(runBuyback({ connection: {} as never, wallet: new PublicKey(HARVO_CREATOR), key: null, prices: async () => ({ solUsd: 1, coinUsd: 1 }) })).rejects.toThrow(/its own/);
  });
  it("refuses a key of another wallet", async () => {
    await expect(runBuyback({ connection: {} as never, wallet: Keypair.generate().publicKey, key: Keypair.generate(), prices: async () => ({ solUsd: 1, coinUsd: 1 }) })).rejects.toThrow(/does not belong/);
  });
});

describe("the fee split", () => {
  const mint = new PublicKey(HARVO_MINT);
  const [a, b] = [Keypair.generate().publicKey, Keypair.generate().publicKey];
  const data = (status = 1, m = mint) => {
    const share = (k: PublicKey, bps: number) => Buffer.concat([k.toBuffer(), Buffer.from([bps & 255, bps >> 8])]);
    return Buffer.concat([Buffer.from([216, 74, 9, 0, 56, 140, 93, 75, 254, 1, status]), m.toBuffer(), a.toBuffer(), Buffer.from([1, 2, 0, 0, 0]), share(a, 5000), share(b, 5000)]);
  };
  it("reads who gets what", () => {
    expect(decodeSplit(data(), mint)!.map((s) => [s.address.toBase58(), s.bps])).toEqual([[a.toBase58(), 5000], [b.toBase58(), 5000]]);
  });
  it("refuses a paused split, another coin's, and a short account", () => {
    expect(decodeSplit(data(0), mint)).toBeNull();
    expect(decodeSplit(data(1, a), mint)).toBeNull();
    expect(decodeSplit(data().subarray(0, 100), mint)).toBeNull();
  });
  it("is wrong unless it gives the buyback wallet exactly half", () => {
    const w = b.toBase58();
    expect(splitProblem([{ address: a, bps: 5000 }, { address: b, bps: 5000 }], w)).toBeNull();
    expect(splitProblem([{ address: a, bps: 10_000 }], w)).toMatch(/0%/);
    expect(splitProblem([{ address: a, bps: 4000 }, { address: b, bps: 6000 }], w)).toMatch(/60%/);
  });
  it("finds the coin's real pool", () => expect(poolAddress(mint).toBase58()).toBe("AH7Cyi853HAvhdHd7JVgXj4GFFS2mzuo9fSRvSXuNJiq"));
});

describe("reading burns from the chain", () => {
  const wsol = (accountIndex: number, amount: string, owner: string) => ({ accountIndex, mint: "So11111111111111111111111111111111111111112", owner, uiTokenAmount: { amount } });
  const tx = (instructions: unknown[], over = {}, payer = "W"): ParsedTx => ({ blockTime: 1_766_600_000, transaction: { message: { accountKeys: [{ pubkey: payer }], instructions } }, meta: { err: null, fee: 45_000, preTokenBalances: [wsol(3, "77000000000", "pool"), wsol(4, "5", "fee")], postTokenBalances: [wsol(3, "77249000000", "pool"), wsol(4, "1000005", "fee")], innerInstructions: [], ...over } }) as unknown as ParsedTx;
  const burn = (mint = HARVO_MINT, authority = "W") => ({ program: "spl-token", parsed: { type: "burnChecked", info: { mint, authority, tokenAmount: { amount: "490000000000" } } } });
  const memo = { program: "spl-memo", parsed: BUYBACK_MEMO };
  it("reads the coins burned and the SOL the pool was paid", () => {
    expect(readBurn("s", tx([burn(), memo]), "W")).toMatchObject({ coins: 490_000, sol: 0.25 });
  });
  it("gives no SOL for a burn by hand, and nothing for a failed one or another coin", () => {
    expect(readBurn("s", tx([burn()]), "W")).toMatchObject({ coins: 490_000, sol: null });
    expect(readBurn("s", tx([burn()], { err: "x" }), "W")).toBeNull();
    expect(readBurn("s", tx([burn("Other")]), "W")).toBeNull();
    expect(readBurn("s", null, "W")).toBeNull();
  });
  it("ignores a stranger's burn that copies the memo, whoever pays for it", () => {
    expect(readBurn("s", tx([burn(HARVO_MINT, "Stranger"), memo], {}, "Stranger"), "W")).toBeNull();
    expect(readBurn("s", tx([burn(HARVO_MINT, "Stranger"), memo]), "W")).toBeNull();
    expect(readBurn("s", tx([burn(), memo], {}, "Stranger"), "W")).toBeNull();
    expect(readBurn("s", tx([burn(), memo]), "")).toBeNull();
  });
});
