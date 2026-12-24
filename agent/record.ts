import type { Watched } from "./watch.js";
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { chainHash, GENESIS_HASH } from "./hash.js";
import type { CheckResult } from "./checks.js";
import type { Numbers } from "./decide.js";
import type { HarvestEvent } from "./cost.js";
import { isTestHarvest } from "./decide.js";
import { harvestCounts } from "./receipts.js";
import type { Note } from "./note.js";
import type { Reason } from "./reason.js";
import type { CgRef, OutcomeCode } from "./types.js";

export interface CoinRecord {
  mint: string;
  symbol: string;
  code: OutcomeCode;
  sentence: string;
  numbers: Numbers & Record<string, unknown>;
  cg: CgRef[];
  quote?: {
    leg1: { in: string; out: string; venues: string[] };
    leg2?: { in: string; out: string; venues: string[] };
    impliedPriceUsd: number;
    cgPriceUsd: number;
    gapPct: number;
    costPct: number;
    /** The same cost in USD, and the most it could be once slippage is counted. */
    costUsd?: number;
    worstCostPct?: number;
    sameVenue: boolean;
    /** Pool price from the CoinGecko WebSocket at execution; null when only REST was available. */
    streamPriceUsd?: number | null;
  };
  checks?: CheckResult[];
  sim?: { err: unknown; unitsConsumed: number; bytes: number; logsTail: string[] };
  tx?: { signature: string; status: "CONFIRMED" | "PENDING" | "DROPPED" };
  before?: Record<string, string>;
  after?: Record<string, string>;
  /** Why the agent did this, in plain words, written after the decision and part of the hashed record. */
  reason?: Reason;
}

export interface OwnerRecord {
  owner: string;
  settingsHash: string;
  coins: CoinRecord[];
}

export interface RunBody {
  slot: string;
  version: string;
  mode: "live" | "simulate";
  /** Set when a new permission started this run, instead of the half-hour timer. */
  trigger?: "signed";
  owners: OwnerRecord[];
  durationMs: number;
  alerts?: string[];
  /** Daily note written at 09:00 UTC from the numbered facts of the last 24 hours. */
  note?: Note;
  /** Earlier runs whose receipt was missing or not on chain, posted again by this run. */
  memoRepairs?: MemoRepair[];
  /** Repairs that failed this time, with the reason. */
  memoRepairErrors?: Array<{ n: number; error: string }>;
  /** The public sample wallets, dry-run during this run. Simulated: never counted as harvests, loss booked or CSV rows. */
  watched?: Watched;
}

export interface MemoRepair {
  n: number;
  hash: string;
  sig: string;
}

export interface RunFile extends RunBody {
  n: number;
  prevHash: string;
  hash: string;
  memoSig: string | null;
  /** Why the receipt memo could not be sent, in a few plain words. Not part of the hash. */
  memoError?: string;
}

export interface IndexEntry {
  n: number;
  file: string;
  slot: string;
  hash: string;
  memoSig: string | null;
  harvested: number;
  lossUsd: number;
  missed: boolean;
  codes: Record<string, number>;
  /** How many of the harvests were hand-started tests that book no loss. */
  tests?: number;
}

export interface RunIndex {
  runs: IndexEntry[];
}

const indexPath = (root: string) => join(root, "runs", "index.json");

export function readIndex(root: string): RunIndex {
  const p = indexPath(root);
  if (!existsSync(p)) return { runs: [] };
  return JSON.parse(readFileSync(p, "utf8")) as RunIndex;
}

/** A short, plain reason with anything that looks like a key removed. */
export const shortError = (e: unknown): string =>
  String((e as Error)?.message ?? e).replace(/api-key=[^&\s]+/g, "api-key=…").replace(/\s+/g, " ").slice(0, 160);

export const runFileName = (slotIso: string): string => {
  const d = new Date(slotIso);
  const day = d.toISOString().slice(0, 10);
  const hhmm = d.toISOString().slice(11, 16).replace(":", "");
  return `runs/${day}/${hhmm}.json`;
};

/** The part of a run file that the hash covers. */
export const hashBody = (f: RunFile): unknown => {
  const { hash: _h, memoSig: _m, memoError: _e, ...rest } = f;
  return rest;
};

export function summarize(f: RunFile, file: string): IndexEntry {
  const codes: Record<string, number> = {};
  let harvested = 0;
  let tests = 0;
  let lossUsd = 0;
  for (const o of f.owners)
    for (const c of o.coins) {
      const key = c.code.startsWith("SIM_FAILED") ? "SIM_FAILED" : c.code;
      codes[key] = (codes[key] ?? 0) + 1;
      if (c.code === "HARVESTED") {
        harvested++;
        if (isTestHarvest(c)) tests++;
        else lossUsd += Number(c.numbers.lossUsd ?? 0);
      }
    }
  return { n: f.n, file, slot: f.slot, hash: f.hash, memoSig: f.memoSig, harvested, lossUsd: Number(lossUsd.toFixed(6)), missed: f.alerts?.includes("MISSED") ?? false, codes, ...(tests ? { tests } : {}) };
}

/**
 * Write a run file chained to the previous one. The memo callback sends the on-chain receipt
 * for the hash and returns its signature; if it fails the run is still recorded, without one.
 */
export async function recordRun(
  root: string,
  body: RunBody,
  sendMemo?: (text: string) => Promise<string>,
): Promise<RunFile> {
  const index = readIndex(root);
  const last = index.runs[index.runs.length - 1];
  const n = (last?.n ?? 0) + 1;
  const prevHash = last?.hash ?? GENESIS_HASH;
  const file: RunFile = { ...body, n, prevHash, hash: "", memoSig: null };
  file.hash = chainHash(prevHash, hashBody(file));
  if (sendMemo) {
    try {
      file.memoSig = await sendMemo(`harvo run ${n} ${file.hash}`);
    } catch (e) {
      file.memoSig = null;
      file.memoError = shortError(e);
      console.error(`run ${n}: receipt memo failed: ${file.memoError}`);
    }
  }
  // Two runs can start in the same minute. A published file is never written over.
  const named = runFileName(body.slot);
  const rel = existsSync(join(root, named)) ? named.replace(/\.json$/, `-${n}.json`) : named;
  const abs = join(root, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, JSON.stringify(file, null, 2) + "\n");
  index.runs.push(summarize(file, rel));
  writeFileSync(indexPath(root), JSON.stringify(index, null, 2) + "\n");
  return file;
}

export interface VerifyProblem {
  n: number | null;
  problem: string;
}

/** Recompute every hash and the links between files. */
export function verifyChain(root: string): VerifyProblem[] {
  const problems: VerifyProblem[] = [];
  const index = readIndex(root);
  let prev = GENESIS_HASH;
  let expectedN = 1;
  for (const e of index.runs) {
    const path = join(root, e.file);
    if (!existsSync(path)) {
      problems.push({ n: e.n, problem: `missing file ${e.file}` });
      continue;
    }
    const f = JSON.parse(readFileSync(path, "utf8")) as RunFile;
    if (f.n !== expectedN) problems.push({ n: f.n, problem: `expected run ${expectedN}` });
    if (f.prevHash !== prev) problems.push({ n: f.n, problem: "prevHash does not match the earlier run" });
    const h = chainHash(f.prevHash, hashBody(f));
    if (h !== f.hash) problems.push({ n: f.n, problem: "hash does not match the file contents" });
    if (e.hash !== f.hash) problems.push({ n: f.n, problem: "index hash differs from file" });
    prev = f.hash;
    expectedN = f.n + 1;
  }
  return problems;
}

export interface Stats {
  slotsRun: number;
  /** Harvests that booked a loss. */
  harvests: number;
  /** Hand-started test harvests, counted apart. */
  testHarvests: number;
  /** Runs anchored by their own memo or by a repair memo from a later run. */
  receipts: number;
  runs: number;
  missed: number;
  lossBookedUsd: number;
  firstSlot: string | null;
  lastSlot: string | null;
}

export function stats(root: string): Stats {
  const idx = readIndex(root).runs;
  const repaired = repairMemos(root);
  const s: Stats = { slotsRun: 0, harvests: 0, testHarvests: 0, receipts: 0, runs: idx.length, missed: 0, lossBookedUsd: 0, firstSlot: idx[0]?.slot ?? null, lastSlot: idx[idx.length - 1]?.slot ?? null };
  for (const e of idx) {
    if (e.missed) s.missed++;
    else s.slotsRun++;
    if (e.memoSig || repaired.get(e.n)?.hash === e.hash) s.receipts++;
    s.lossBookedUsd += e.lossUsd;
  }
  const c = harvestCounts(idx);
  s.harvests = c.real;
  s.testHarvests = c.tests;
  s.lossBookedUsd = Number(s.lossBookedUsd.toFixed(6));
  return s;
}

export const listRunFiles = (root: string): string[] => {
  const base = join(root, "runs");
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(join(base, d.name)).map((f) => join("runs", d.name, f)));
};

function readRun(root: string, file: string): RunFile {
  return JSON.parse(readFileSync(join(root, file), "utf8")) as RunFile;
}

/** Records of one owner and coin across all runs, oldest first. */
export function coinHistory(root: string, owner: string, mint: string): Array<{ run: RunFile; coin: CoinRecord; settingsHash: string }> {
  const out: Array<{ run: RunFile; coin: CoinRecord; settingsHash: string }> = [];
  for (const e of readIndex(root).runs) {
    if (!existsSync(join(root, e.file))) continue;
    const run = readRun(root, e.file);
    for (const o of run.owners)
      if (o.owner === owner)
        for (const c of o.coins) if (c.mint === mint) out.push({ run, coin: c, settingsHash: o.settingsHash });
  }
  return out;
}

/** True when this coin was already harvested on the given UTC day. */
export const harvestedOn = (root: string, owner: string, mint: string, day: string): boolean =>
  coinHistory(root, owner, mint).some((h) => h.coin.code === "HARVESTED" && h.run.slot.slice(0, 10) === day);

/** Raw units sold for this coin under the grant with the given settings hash. */
export const spentUnderGrant = (root: string, owner: string, mint: string, settingsHash: string): bigint =>
  coinHistory(root, owner, mint)
    .filter((h) => h.coin.code === "HARVESTED" && h.settingsHash === settingsHash)
    .reduce((sum, h) => sum + BigInt(String(h.coin.numbers.amountRaw ?? "0")), 0n);

/** Harvests the agent made for this coin, as events for the average-cost walk. */
export function harvestEvents(root: string, owner: string, mint: string, decimals: number, landedPending: ReadonlySet<string> = new Set()): HarvestEvent[] {
  const scale = 10 ** decimals;
  const out: HarvestEvent[] = [];
  for (const h of coinHistory(root, owner, mint)) {
    const c = h.coin;
    if (c.code !== "HARVESTED" && !(c.code === "PENDING" && c.tx && landedPending.has(c.tx.signature))) continue;
    const soldRaw = BigInt(String(c.numbers.amountRaw ?? "0"));
    if (soldRaw === 0n) continue;
    let rebuyRaw: bigint | null = null;
    if (c.before && c.after) rebuyRaw = BigInt(c.after.ownerUnits ?? "0") - (BigInt(c.before.ownerUnits ?? "0") - soldRaw);
    if ((rebuyRaw === null || rebuyRaw < 0n) && c.quote?.leg2) rebuyRaw = BigInt(c.quote.leg2.out);
    if (rebuyRaw === null || rebuyRaw < 0n) continue;
    out.push({ time: h.run.slot, tx: c.tx?.signature ?? null, soldUnits: Number(soldRaw) / scale, rebuyUnits: Number(rebuyRaw) / scale, rebuyPriceUsd: Number(c.numbers.priceUsd ?? 0) });
  }
  return out;
}

/** Every run file, oldest first. */
export const readAllRuns = (root: string): RunFile[] => readIndex(root).runs.filter((e) => existsSync(join(root, e.file))).map((e) => readRun(root, e.file));

export interface PendingRebuy {
  dueAt: string;
  usdcRaw: bigint;
  sellTx: string;
}

/** The oldest 31-day sale of this coin that has not been bought back yet. */
export function pendingRebuy(root: string, owner: string, mint: string): PendingRebuy | null {
  const hist = coinHistory(root, owner, mint);
  const done = new Set(hist.filter((h) => h.coin.code === "REBOUGHT").map((h) => String(h.coin.numbers.rebuyOf ?? "")));
  for (const h of hist) {
    const n = h.coin.numbers;
    if (h.coin.code === "HARVESTED" && n.rebuyDueAt && n.rebuyUsdcRaw && h.coin.tx && !done.has(h.coin.tx.signature)) {
      return { dueAt: String(n.rebuyDueAt), usdcRaw: BigInt(String(n.rebuyUsdcRaw)), sellTx: h.coin.tx.signature };
    }
  }
  return null;
}

/** Runs from the UTC day of `now`, oldest first. The daily note covers only these. */
export function runsOfDay(root: string, now: Date): RunFile[] {
  const day = now.toISOString().slice(0, 10);
  return readIndex(root).runs.filter((e) => e.slot.slice(0, 10) === day).map((e) => readRun(root, e.file));
}

/** The note is due in the first slot at or after 09:00 UTC that has no note yet today. */
export function noteDue(root: string, now: Date): boolean {
  if (now.getUTCHours() < 9) return false;
  const day = now.toISOString().slice(0, 10);
  return !readIndex(root).runs.some((e) => e.slot.slice(0, 10) === day && readRun(root, e.file).note);
}

/** Repair memos found in any run file: run number and hash mapped to the signature of the repair. */
export function repairMemos(root: string): Map<number, MemoRepair & { by: number }> {
  const out = new Map<number, MemoRepair & { by: number }>();
  for (const e of readIndex(root).runs) {
    const f = readRun(root, e.file);
    for (const r of f.memoRepairs ?? []) out.set(r.n, { ...r, by: f.n });
  }
  return out;
}

/** Runs from the last `window` whose receipt is missing or not on chain and that no later repair covers. */
export async function runsNeedingRepair(root: string, onChain: (sig: string) => Promise<boolean>, window = 20): Promise<Array<{ n: number; hash: string }>> {
  const repaired = repairMemos(root);
  const out: Array<{ n: number; hash: string }> = [];
  for (const e of readIndex(root).runs.slice(-window)) {
    const fix = repaired.get(e.n);
    if (fix && fix.hash === e.hash && (await onChain(fix.sig))) continue;
    if (e.memoSig && (await onChain(e.memoSig))) continue;
    out.push({ n: e.n, hash: e.hash });
  }
  return out;
}
