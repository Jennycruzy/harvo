import { createHash } from "node:crypto";

export const sha256 = (data: string | Uint8Array): string =>
  createHash("sha256").update(data).digest("hex");

import { canonical, GENESIS_HASH } from "./canonical.js";

export { canonical, GENESIS_HASH };

export const settingsHash = (settings: unknown): string => sha256(canonical(settings));

/** Hash of a run file: sha256(prevHash + canonical body). Body excludes hash and memoSig. */
export function chainHash(prevHash: string, body: unknown): string {
  return sha256(prevHash + canonical(body));
}
