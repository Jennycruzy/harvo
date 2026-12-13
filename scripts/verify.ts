// Recomputes every run hash and checks the on-chain memo of each run.
// Usage: npm run verify [-- --dir <folder>]   (default: reads the public data branch)
import { Connection } from "@solana/web3.js";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { verifyChain, type RunIndex } from "../agent/record.js";
import { verifyMemos } from "../agent/verify.js";

const argv = process.argv.slice(2);
const flag = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };

async function download(): Promise<string> {
  const repo = process.env.DATA_REPO;
  if (!repo) throw new Error("Pass --dir <folder> or set DATA_REPO (owner/name) to read the public data branch");
  const branch = process.env.DATA_BRANCH ?? "data";
  const headers: Record<string, string> = process.env.GH_READ_TOKEN ? { authorization: `Bearer ${process.env.GH_READ_TOKEN}` } : {};
  const base = `https://raw.githubusercontent.com/${repo}/${branch}`;
  const get = async (p: string) => {
    const r = await fetch(`${base}/${p}`, { headers });
    if (!r.ok) throw new Error(`${p}: ${r.status}`);
    return r.text();
  };
  const root = mkdtempSync(join(tmpdir(), "harvo-verify-"));
  const indexText = await get("runs/index.json");
  const put = (p: string, t: string) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), t); };
  put("runs/index.json", indexText);
  for (const e of (JSON.parse(indexText) as RunIndex).runs) put(e.file, await get(e.file));
  return root;
}

const root = flag("dir") ?? (await download());
const rpc = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const chain = verifyChain(root);
console.log(chain.length ? `hash chain: ${chain.length} problem(s)` : "hash chain: every run links to the one before it and every hash matches");
for (const p of chain) console.log(`  run ${p.n}: ${p.problem}`);
const notes: string[] = [];
const memos = process.argv.includes("--no-chain-check") ? [] : await verifyMemos(new Connection(rpc, "confirmed"), root, undefined, notes);
console.log(memos.length ? `on-chain receipts: ${memos.length} problem(s)` : "on-chain receipts: every run is anchored (by its own memo, or by a repair memo from a later run)");
for (const p of memos) console.log(`  run ${p.n}: ${p.problem}`);
for (const n of notes) console.log(`  note: ${n}`);
process.exit(chain.length || memos.length ? 1 : 0);
