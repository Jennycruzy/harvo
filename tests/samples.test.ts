import { describe, expect, it } from "vitest";
import { bookedRow, heroRows, rankSamples, samplesFile, type SamplePick } from "../agent/samples.js";

const pick = (address: string, symbol: string, lossUsd: number): SamplePick => ({
  address, symbol, lossUsd, rows: [{ symbol, units: 10, paidUsd: 300, nowUsd: 100, lossUsd: 200 }],
});

describe("rankSamples", () => {
  it("keeps the three biggest, one per wallet, on coins people keep", () => {
    const out = rankSamples([pick("walletA", "WIF", 120), pick("b", "Bonk", 900), pick("c", "NOPE", 5000), pick("walletA", "JUP", 400), pick("d", "RAY", 60), pick("e", "PYTH", 300)]);
    expect(out.map((s) => `${s.address}:${s.symbol}`)).toEqual(["b:Bonk", "walletA:JUP", "e:PYTH"]);
  });
  it("returns fewer when fewer pass", () => {
    expect(rankSamples([pick("walletA", "WIF", 120)])).toHaveLength(1);
  });
});

describe("bookedRow", () => {
  it("scales units, cost and value to the part that would be sold", () => {
    const r = bookedRow({ symbol: "X", units: 100, paidUsd: 1000, nowUsd: 200, lossUsd: 800 }, 400);
    expect(r).toEqual({ symbol: "X", units: 50, paidUsd: 500, nowUsd: 100, lossUsd: 400 });
  });
  it("never sells more than the wallet holds", () => {
    expect(bookedRow({ symbol: "X", units: 1, paidUsd: 10, nowUsd: 2, lossUsd: 8 }, 20).units).toBe(1);
  });
});

describe("samplesFile", () => {
  const a = { ...pick("WalletOne", "Bonk", 7000), hero: [{ symbol: "Bonk", units: 5, paidUsd: 80, nowUsd: 9, lossUsd: 71 }] };
  const text = samplesFile([a, pick("WalletTwo", "JUP", 400), pick("WalletThree", "PYTH", 300)], "2026-12-15");
  it("records the date and the three wallets", () => {
    expect(text).toContain('SAMPLES_PICKED = "2026-12-15"');
    expect(text).toContain('label: "Sample wallet 3", address: "WalletThree", bookedUsd: 300 }');
    expect(text).toContain('bookedUsd: 7000 }');
  });
  it("uses the biggest wallet's simulated rows for the landing picture", () => {
    expect(text).toContain('{ symbol: "Bonk", units: 5, paidUsd: 80, nowUsd: 9, lossUsd: 71 }');
    expect(heroRows(a)).toHaveLength(1);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { heroFromResult, pickFromResult } from "../agent/samples.js";
import { HERO_COINS, SAMPLE_WALLETS } from "../web/lib/samples.js";
import type { DryRunResult } from "../agent/dryrun.js";

const saved = JSON.parse(readFileSync(join(__dirname, "..", "web", "lib", "sample-results.json"), "utf8")) as Record<string, DryRunResult>;

describe("the landing picture is the saved dry run", () => {
  const first = saved[SAMPLE_WALLETS[0]!.address]!;
  it("shows only the coin the dry-run page picked and passed, with the loss the page shows", () => {
    expect(HERO_COINS.map((c) => c.symbol)).toEqual([first.picked!.symbol]);
    expect(first.canHarvest).toBe(true);
    expect(HERO_COINS[0]!.lossUsd).toBeCloseTo(Number(first.outcome!.numbers.lossUsd), 2);
    expect(HERO_COINS.map((c) => c.symbol)).not.toContain("WETH");
  });
  it("every sample's booked line equals what its saved dry run says", () => {
    for (const w of SAMPLE_WALLETS) expect(w.bookedUsd).toBeCloseTo(Number(saved[w.address]!.outcome!.numbers.lossUsd), 2);
  });
  it("a wallet whose dry run does not pass has no hero coin", () => {
    expect(heroFromResult({ ...first, canHarvest: false })).toEqual([]);
    expect(heroFromResult({ ...first, harvest: { ...first.harvest!, checks: [{ name: "a", pass: false, detail: "" } as never] } })).toEqual([]);
    expect(pickFromResult("x", first).hero).toHaveLength(1);
  });
});

describe("the landing picture says what the simulation says about the round trip", () => {
  const first = saved[SAMPLE_WALLETS[0]!.address]!;
  const hero = HERO_COINS[0]!;
  it("sold, held, bought back and kept all come from the saved dry run", () => {
    const scale = 10 ** first.picked!.decimals;
    expect(hero.heldUnits).toBeCloseTo(first.picked!.units, 1);
    expect(hero.units).toBeCloseTo(Number(first.outcome!.numbers.units), 1);
    expect(hero.boughtBackUnits).toBeCloseTo(Number(first.harvest!.quote!.leg2!.out) / scale, 1);
    expect(hero.keptUnits).toBeCloseTo(Number(first.harvest!.after!.ownerUnits) / scale, 1);
    expect(hero.costPct).toBeCloseTo(first.harvest!.quote!.costPct, 4);
  });
  it("what comes back is less than what was sold by about the cost, and the sale is capped below what is held", () => {
    expect(hero.boughtBackUnits!).toBeLessThan(hero.units);
    expect(1 - hero.boughtBackUnits! / hero.units).toBeCloseTo(hero.costPct! / 100, 3);
    expect(hero.units).toBeLessThan(hero.heldUnits!);
  });
});
