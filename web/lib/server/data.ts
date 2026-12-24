import "server-only";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { settingsHash } from "@agent/hash";
import type { OwnerFile } from "@agent/owners";
import { spentCoins } from "@agent/topup";
import type { RunFile, RunIndex } from "@agent/record";
import { REPAIR_WINDOW, sentHarvest, snapshotEntries } from "@agent/pick";
import { mapLimit } from "@agent/pool";
import { env } from "./env";

/** Run files come from DATA_DIR when set (local or server), otherwise from the data branch on GitHub. */
export async function readText(rel: string): Promise<string | null> {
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

/**
 * The record as it is this second. Files read by branch name can be minutes old, so this asks GitHub for the newest
 * commit and reads the files of that commit, which can never be stale.
 */
export async function freshReader(): Promise<(rel: string) => Promise<string | null>> {
  const repo = env("DATA_REPO");
  if (env("DATA_DIR") || !repo) return readText;
  const branch = env("DATA_BRANCH") ?? "data";
  const refs = await fetch(`https://github.com/${repo}/info/refs?service=git-upload-pack`, { cache: "no-store" });
  const sha = refs.ok ? (await refs.text()).match(new RegExp(`([0-9a-f]{40}) refs/heads/${branch}\\b`))?.[1] : undefined;
  if (!sha) return readText;
  return async (rel) => {
    const r = await fetch(`https://raw.githubusercontent.com/${repo}/${sha}/${rel}`, { cache: "no-store" });
    return r.ok ? r.text() : null;
  };
}

/** The first run that checked this wallet under the permission with this settings hash, among the newest runs since it was signed. */
export async function firstRunFor(owner: string, hash: string, since: number): Promise<RunFile | null> {
  const read = await freshReader();
  const t = await read("runs/index.json");
  if (!t) return null;
  const recent = (JSON.parse(t) as RunIndex).runs.slice(-4).filter((e) => Date.parse(e.slot) >= Math.max(since, Date.now() - 3_600_000) && !e.missed);
  for (const e of recent) {
    const f = await read(e.file);
    const run = f ? (JSON.parse(f) as RunFile) : null;
    if (run?.owners.some((o) => o.owner === owner && o.settingsHash === hash)) return run;
  }
  return null;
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

/** When a run beyond the kept index was last looked for; anyone can ask for one, so it is done at most every ten seconds. */
let lookedAhead = 0;

export async function loadRun(n: number): Promise<RunFile | null> {
  const index = (await loadIndex()).runs;
  const entry = index.find((r) => r.n === n);
  if (entry) return readRunFile(entry.file);
  // A run published a moment ago may not be in the kept index yet.
  const last = index.at(-1)?.n ?? 0;
  if (n <= last || n > last + 5 || Date.now() - lookedAhead < 10_000) return null;
  lookedAhead = Date.now();
  const read = await freshReader();
  const t = await read("runs/index.json");
  const fresh = t ? (JSON.parse(t) as RunIndex).runs.find((r) => r.n === n) : undefined;
  const f = fresh ? await read(fresh.file) : null;
  return f ? (JSON.parse(f) as RunFile) : null;
}

export async function loadEntries(entries: Array<{ file: string }>): Promise<RunFile[]> {
  return (await mapLimit(entries, READ_AT_ONCE, (e) => readRunFile(e.file))).filter((r): r is RunFile => r !== null);
}

/** One run and the later ones that may have posted its receipt again. */
export async function loadRunWithRepairs(run: RunFile): Promise<RunFile[]> {
  const later = (await loadIndex()).runs.filter((e) => e.n > run.n && e.n <= run.n + REPAIR_WINDOW);
  return [run, ...(await loadEntries(later))];
}

/** The whole index and the run files the counters need, read once together, so counters built from it always agree. */
export interface Snapshot {
  index: RunIndex["runs"];
  runs: RunFile[];
}
export async function loadSnapshot(newest = 300): Promise<Snapshot> {
  const index = (await loadIndex()).runs;
  return { index, runs: await loadEntries(snapshotEntries(index, newest)) };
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
  return loadEntries((await loadIndex()).runs.filter(sentHarvest));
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
