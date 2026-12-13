import { createHash } from "node:crypto";

export const sha256 = (data: string | Uint8Array): string =>
  createHash("sha256").update(data).digest("hex");

/** JSON with sorted keys so the same object always hashes the same. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(",")}}`;
}

export const settingsHash = (settings: unknown): string => sha256(canonical(settings));

export const GENESIS_HASH = "0".repeat(64);

/** Hash of a run file: sha256(prevHash + canonical body). Body excludes hash and memoSig. */
export function chainHash(prevHash: string, body: unknown): string {
  return sha256(prevHash + canonical(body));
}
