import { describe, expect, it } from "vitest";
import { latestHolderHarvest, ownWork, ownWorkText } from "../agent/ownwork.js";
import { TEST_HARVEST_NOTE } from "../agent/decide.js";
import { DEMO_WALLET, HOLDER_WALLET } from "../agent/wallets.js";
import type { RunFile } from "../agent/record.js";

const coin = (symbol: string, sig: string, loss: number, extra: Record<string, unknown> = {}, status = "SENT") =>
  ({ mint: `Mint${symbol}`, symbol, code: "HARVESTED", sentence: "x", numbers: { lossUsd: loss, ...extra }, tx: { signature: sig, status } }) as never;
const run = (n: number, owners: Array<[string, unknown[]]>) => ({ n, owners: owners.map(([owner, coins]) => ({ owner, coins })) }) as unknown as RunFile;

const runs = [
  run(1, [[DEMO_WALLET, [coin("WIF", "s1", 0, { note: TEST_HARVEST_NOTE })]]]),
  run(5, [[HOLDER_WALLET, [coin("REAL", "s5", 4)]]]),
  run(59, [[HOLDER_WALLET, [coin("REAL", "s59", 5.5)]]]),
  run(65, [[DEMO_WALLET, [coin("WIF", "s65", 0.05)]]]),
  run(66, [[DEMO_WALLET, [coin("POPCAT", "s66a", 0.07), coin("FARTCOIN", "s66b", 0.07)]]]),
  run(67, [[DEMO_WALLET, [coin("JUP", "s67", 1)]]]),
];

describe("ownWork", () => {
  const w = ownWork(runs, { s59: "landed", s65: "landed", s66a: "landed", s66b: "landed", s67: "did_not_land" });
  it("counts landed loss-booking harvests from timer runs only", () => {
    expect(w.coins.map((c) => c.symbol)).toEqual(["REAL", "WIF", "POPCAT", "FARTCOIN"]);
    expect(w.runs).toEqual([59, 65, 66]);
    expect(w.wallets).toBe(2);
    expect(w.realHolders).toBe(1);
  });
  it("reads one line", () => {
    expect(ownWorkText(w)).toBe("Harvested on its own 4 times: a real holder's coin (run 59) and WIF, POPCAT, FARTCOIN on our demo wallet (runs 65, 66)");
  });
  it("uses the singular and drops the holder part when there is none", () => {
    const one = ownWork([runs[0]!, runs[3]!], { s65: "landed" });
    expect(ownWorkText(one)).toBe("Harvested on its own 1 time: WIF on our demo wallet (run 65)");
  });
  it("trusts a confirmed record when the chain was not asked", () => {
    const c = ownWork([run(20, [["H", [coin("REAL", "x", 2, {}, "CONFIRMED")]]])], {});
    expect(c.coins).toHaveLength(1);
  });
});

describe("latestHolderHarvest", () => {
  const rs = [
    run(59, [["6eZVgMDo36XBA3uDZXFWUYLEHKYUnLrtL5w48mxk2GqK", [coin("REAL", "h59", 5.5)]]]),
    run(66, [["BUNwbMn4zG1eU6HHDxPmEPT2ue2EY5PazimFFqiRzeTK", [coin("POPCAT", "d66", 0.07)]]]),
  ];
  it("skips the demo wallet's newer harvest and finds the holder's", () => {
    expect(latestHolderHarvest(rs, { h59: "landed", d66: "landed" })?.n).toBe(59);
  });
  it("skips a holder harvest that did not land", () => {
    expect(latestHolderHarvest(rs, { h59: "did_not_land", d66: "landed" })).toBeNull();
  });
});
