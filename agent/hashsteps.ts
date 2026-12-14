import { chainHash } from "./hash.js";
import { hashBody, type RunFile } from "./record.js";

/** The fields of a run file that the hash leaves out: the hash itself, the receipt signature (known only after) and the receipt error note. */
export const HASH_LEFT_OUT = ["hash", "memoSig", "memoError"] as const;

/** The jq filter that gives the same text as the canonical form, for a reader who has only sha256sum and jq 1.7 or newer. */
export const JQ_FILTER = "del(.hash, .memoSig, .memoError)";

/** The pieces of a worked example for one run, in the order a reader would produce them. */
export function workedExample(f: RunFile, canonicalBody: string): { prevHash: string; bodyLength: number; bodyStart: string; recomputed: string; stored: string } {
  return {
    prevHash: f.prevHash,
    bodyLength: canonicalBody.length,
    bodyStart: canonicalBody.slice(0, 120),
    recomputed: chainHash(f.prevHash, hashBody(f)),
    stored: f.hash,
  };
}
