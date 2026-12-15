import "server-only";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { settingsHash } from "@agent/hash";
import type { OwnerFile } from "@agent/owners";
import { spentCoins } from "@agent/topup";
import type { RunFile, RunIndex } from "@agent/record";
import { mapLimit } from "@agent/pool";
import { env } from "./env";

/** Run files come from DATA_DIR when set (local or server), otherwise from the data branch on GitHub. */
async function readText(rel: string): Promise<string | null> {
  const dir = env("DATA_DIR");
  if (dir) {
    const p = join(dir, rel);
    return existsSync(p) ? readFileSync(p, "utf8") : null;
  }
  const repo = env("DATA_REPO");
  if (!repo) return null;
  const branch = env("DATA_BRANCH") ?? "data";
  const token = env("GH_READ_TOKEN");
  const res = await fetch(`https://raw.githubusercontent.com/${repo}/${branch}/${rel}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    next: { revalidate: 60 },
  });
  return res.ok ? res.text() : null;
}

/** The index changes every half hour, so it is kept for a minute; concurrent readers share one read. */
const INDEX_TTL_MS = 60_000;
let indexRead: { at: number; value: Promise<RunIndex> } | null = null;

export async function loadIndex(): Promise<RunIndex> {
  const now = Date.now();
  if (!indexRead || now - indexRead.at > INDEX_TTL_MS) {
    const value = readText("runs/index.json").then((t) => (t ? (JSON.parse(t) as RunIndex) : { runs: [] }));
    indexRead = { at: now, value };
    // A failed read must not stick for a minute.
    value.catch(() => { if (indexRead?.value === value) indexRead = null; });
  }
  return indexRead.value;
}

/** A run file never changes once published, so it is read once and kept. */
const runFiles = new Map<string, Promise<RunFile | null>>();
const MAX_KEPT_RUNS = 2000;

function readRunFile(file: string): Promise<RunFile | null> {
  let p = runFiles.get(file);
  if (!p) {
    if (runFiles.size >= MAX_KEPT_RUNS) runFiles.clear();
    p = readText(file).then((t) => (t ? (JSON.parse(t) as RunFile) : null));
    runFiles.set(file, p);
    // A missing or failed read is tried again next time.
    p.then((v) => { if (!v) runFiles.delete(file); }, () => runFiles.delete(file));
  }
  return p;
}

const READ_AT_ONCE = 8;

export async function loadRun(n: number): Promise<RunFile | null> {
  const entry = (await loadIndex()).runs.find((r) => r.n === n);
  return entry ? readRunFile(entry.file) : null;
}

export async function loadAllRuns(limit = 200): Promise<RunFile[]> {
  const idx = (await loadIndex()).runs.slice(-limit);
  return (await mapLimit(idx, READ_AT_ONCE, (e) => readRunFile(e.file))).filter((r): r is RunFile => r !== null);
}

/** The index and the run files it lists, read once together, so counters built from it always agree. */
export interface Snapshot {
  index: RunIndex["runs"];
  runs: RunFile[];
}
export async function loadSnapshot(limit = 1000): Promise<Snapshot> {
  const index = (await loadIndex()).runs.slice(-limit);
  const runs = (await mapLimit(index, READ_AT_ONCE, (e) => readRunFile(e.file))).filter((r): r is RunFile => r !== null);
  return { index, runs };
}

/** The grant of the owner in the latest run, read from owners/ in the record. Null when there is none or it does not match its hash. */
export async function loadLiveGrant(): Promise<OwnerFile | null> {
  const idx = (await loadIndex()).runs;
  const last = idx[idx.length - 1];
  if (!last) return null;
  const run = await loadRun(last.n);
  const owner = run?.owners[0]?.owner;
  if (!owner) return null;
  const t = await readText(`owners/${owner}.json`);
  if (!t) return null;
  const f = JSON.parse(t) as OwnerFile;
  return settingsHash(f.settings) === f.hash ? f : null;
}

/** Only the runs that sent a harvest, found from the index so the rest are never fetched. */
export async function loadHarvestRuns(): Promise<RunFile[]> {
  const wanted = (await loadIndex()).runs.filter((e) => e.codes.HARVESTED || e.codes.PENDING);
  return (await mapLimit(wanted, READ_AT_ONCE, (e) => readRunFile(e.file))).filter((r): r is RunFile => r !== null);
}

/** One owner's grant from owners/ in the record, or null when there is none or it does not match its hash. */
export async function loadOwnerGrant(owner: string): Promise<OwnerFile | null> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(owner)) return null;
  const t = await readText(`owners/${owner}.json`);
  if (!t) return null;
  const f = JSON.parse(t) as OwnerFile;
  return settingsHash(f.settings) === f.hash ? f : null;
}

/** Coins of this owner whose budget was used up in the newest run. */
export async function loadSpentCoins(owner: string): Promise<Array<{ mint: string; symbol: string }>> {
  const last = (await loadIndex()).runs.at(-1);
  return last ? spentCoins(await loadRun(last.n), owner) : [];
}
