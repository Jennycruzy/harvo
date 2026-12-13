import { Connection } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { withRetry } from "./rpc.js";
import { readIndex, repairMemos, verifyChain, type RunFile, type VerifyProblem } from "./record.js";

let pauseMs = 250;
/** Test hook: no pause between reads. */
export const setVerifyPause = (ms: number) => { pauseMs = ms; };

async function memoCarries(c: Connection, sig: string, text: string): Promise<boolean> {
  // The public Solana endpoint rate-limits, so wait between reads and retry a refused one.
  await new Promise((r) => setTimeout(r, pauseMs));
  const tx = await withRetry(() => c.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }), 6, 1500);
  if (!tx || tx.meta?.err) return false;
  return (tx.meta?.logMessages ?? []).join("\n").includes(text);
}

/**
 * Check that each run is anchored on chain: its own memo carries its hash, or a later run posted
 * the same run number and hash again (a repair). `notes` gets one plain line per repaired run.
 */
export async function verifyMemos(c: Connection, root: string, onProgress?: (n: number) => void, notes: string[] = []): Promise<VerifyProblem[]> {
  const problems: VerifyProblem[] = [];
  const repairs = repairMemos(root);
  for (const e of readIndex(root).runs) {
    onProgress?.(e.n);
    const f = JSON.parse(readFileSync(join(root, e.file), "utf8")) as RunFile;
    const text = `harvo run ${f.n} ${f.hash}`;
    if (f.memoSig && (await memoCarries(c, f.memoSig, text))) continue;
    const fix = repairs.get(f.n);
    if (fix && fix.hash === f.hash && (await memoCarries(c, fix.sig, text))) {
      notes.push(`run ${f.n}: its own receipt did not land, so run ${fix.by} posted it again. The repair is on chain.`);
      continue;
    }
    problems.push({ n: f.n, problem: f.memoSig ? "no receipt on chain carries this run's hash" : "no receipt was sent and no later run repaired it" });
  }
  return problems;
}

export { verifyChain };
