import "server-only";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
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
