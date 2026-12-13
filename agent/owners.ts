import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { settingsHash } from "./hash.js";
import type { Settings } from "./types.js";

export interface OwnerFile {
  settings: Settings;
  /** Hash of the settings, also written on chain in the grant memo. */
  hash: string;
  /** Signature of the grant transaction. */
  grantSig: string;
}

export class OwnerFileError extends Error {}

export function loadOwners(dir: string): OwnerFile[] {
  if (!existsSync(dir)) return [];
  const out: OwnerFile[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(readFileSync(join(dir, name), "utf8")) as OwnerFile;
    if (settingsHash(f.settings) !== f.hash) throw new OwnerFileError(`${name}: settings do not match their hash`);
    out.push(f);
  }
  return out;
}

/** The grant memo text the owner signed with the permission. */
export const grantMemo = (hash: string): string => `harvo grant ${hash}`;
export const revokeMemo = (owner: string): string => `harvo revoke ${owner}`;
