import { Connection } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readIndex, verifyChain, type RunFile, type VerifyProblem } from "./record.js";

/** Check that each run's memo transaction on chain carries the run's hash. */
export async function verifyMemos(c: Connection, root: string, onProgress?: (n: number) => void): Promise<VerifyProblem[]> {
  const problems: VerifyProblem[] = [];
  for (const e of readIndex(root).runs) {
    onProgress?.(e.n);
    const f = JSON.parse(readFileSync(join(root, e.file), "utf8")) as RunFile;
    if (!f.memoSig) {
      problems.push({ n: f.n, problem: "no memo signature (receipt was not sent)" });
      continue;
    }
    const tx = await c.getParsedTransaction(f.memoSig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    if (!tx || tx.meta?.err) {
      problems.push({ n: f.n, problem: "memo transaction not found or failed" });
      continue;
    }
    const logs = (tx.meta?.logMessages ?? []).join("\n");
    if (!logs.includes(`harvo run ${f.n} ${f.hash}`)) problems.push({ n: f.n, problem: "memo text does not match the run hash" });
  }
  return problems;
}

export { verifyChain };
