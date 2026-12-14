import "server-only";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { settingsHash } from "@agent/hash";
import type { OwnerFile } from "@agent/owners";
import { spentCoins } from "@agent/topup";
import type { RunFile, RunIndex } from "@agent/record";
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

export async function loadIndex(): Promise<RunIndex> {
  const t = await readText("runs/index.json");
  return t ? (JSON.parse(t) as RunIndex) : { runs: [] };
}

export async function loadRun(n: number): Promise<RunFile | null> {
  const entry = (await loadIndex()).runs.find((r) => r.n === n);
  if (!entry) return null;
  const t = await readText(entry.file);
  return t ? (JSON.parse(t) as RunFile) : null;
}

export async function loadAllRuns(limit = 200): Promise<RunFile[]> {
  const idx = (await loadIndex()).runs.slice(-limit);
  const out: RunFile[] = [];
  for (const e of idx) {
    const t = await readText(e.file);
    if (t) out.push(JSON.parse(t) as RunFile);
  }
  return out;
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
  const out: RunFile[] = [];
  for (const e of (await loadIndex()).runs) {
    if (!e.codes.HARVESTED && !e.codes.PENDING) continue;
    const t = await readText(e.file);
    if (t) out.push(JSON.parse(t) as RunFile);
  }
  return out;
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
