import { readFileSync, existsSync } from "node:fs";

/** Load KEY=VALUE lines into process.env without overriding values that are already set. */
export function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const [, k, raw] = m;
    if (k && process.env[k] === undefined) process.env[k] = raw!.replace(/^"(.*)"$/, "$1");
  }
}

export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}
