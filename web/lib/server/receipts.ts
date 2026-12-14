import "server-only";
import type { RunFile } from "@agent/record";
import { receiptsOf, receiptSigs, type Receipt } from "@agent/receipts";
import { chainSeen } from "./landing";

/** The receipt of each run, asking the chain about every memo. When the chain cannot be asked, a run's own memo is taken as it is. */
export async function receiptsFor(runs: RunFile[]): Promise<Map<number, Receipt>> {
  let seen: Record<string, "landed" | "failed" | "missing" | "unknown"> = {};
  try {
    seen = Object.fromEntries(await chainSeen(receiptSigs(runs)));
  } catch {
    /* keep the recorded memos */
  }
  return receiptsOf(runs, seen);
}
