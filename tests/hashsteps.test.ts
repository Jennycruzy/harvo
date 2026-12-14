import { createHash } from "node:crypto";
import { execSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { HASH_LEFT_OUT, JQ_FILTER, workedExample } from "../agent/hashsteps.js";
import { canonical } from "../agent/canonical.js";
import { hashBody, recordRun, type RunBody, type RunFile } from "../agent/record.js";

/** The steps on the verify page, written out a second time and without using the agent's own code. */
function sortedJson(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(sortedJson).join(",") + "]";
  if (v !== null && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return "{" + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + sortedJson(o[k])).join(",") + "}";
  }
  return JSON.stringify(v);
}
function documentedHash(file: Record<string, unknown>): string {
  const body = { ...file };
  for (const k of HASH_LEFT_OUT) delete body[k];
  return createHash("sha256").update(String(file.prevHash) + sortedJson(body), "utf8").digest("hex");
}

const real = (name: string) => JSON.parse(readFileSync(join(__dirname, "..", "web", "public", "replay", name), "utf8")) as RunFile;

describe("how the hashes work, as documented", () => {
  it.each(["latest.json", "setup-test.json"])("the documented steps reproduce the stored hash of the real run in %s", (name) => {
    const f = real(name);
    expect(documentedHash(f as never)).toBe(f.hash);
  });

  it("the worked example on a real run recomputes to the stored hash", () => {
    const f = real("latest.json");
    const ex = workedExample(f, canonical(hashBody(f)));
    expect(ex.recomputed).toBe(ex.stored);
    expect(ex.bodyLength).toBeGreaterThan(1000);
  });

  it("changing the receipt signature or its error note does not change the hash, changing anything else does", () => {
    const f = real("latest.json");
    expect(documentedHash({ ...f, memoSig: "other", memoError: "x" } as never)).toBe(f.hash);
    expect(documentedHash({ ...f, durationMs: f.durationMs + 1 } as never)).not.toBe(f.hash);
    expect(documentedHash({ ...f, prevHash: "0".repeat(64) } as never)).not.toBe(f.hash);
  });

  describe("a run written now", () => {
    let root = "";
    afterEach(() => rmSync(root, { recursive: true, force: true }));
    it("follows the same steps, with a failed receipt noted but not hashed", async () => {
      root = mkdtempSync(join(tmpdir(), "harvo-hash-"));
      const body: RunBody = { slot: "2026-12-14T10:00:00.000Z", version: "t", mode: "live", owners: [{ owner: "O", settingsHash: "h", coins: [] }], durationMs: 12, alerts: ["a"] };
      const first = await recordRun(root, body, async () => { throw new Error("rpc down"); });
      expect(first.memoError).toBeTruthy();
      expect(documentedHash(first as never)).toBe(first.hash);
      const second = await recordRun(root, { ...body, slot: "2026-12-14T10:30:00.000Z", note: { text: "n", source: "template" } as never }, async () => "SIG");
      expect(second.prevHash).toBe(first.hash);
      expect(documentedHash(second as never)).toBe(second.hash);
    });
  });

  const jq = spawnSync("jq", ["--version"]);
  const jqOk = jq.status === 0 && /^jq-1\.(7|[89]|\d\d)/.test(String(jq.stdout));
  it.skipIf(!jqOk)("the shell steps on the page, with jq and sha256sum, print the stored hash", () => {
    const file = join(__dirname, "..", "web", "public", "replay", "latest.json");
    const out = execSync(`prev=$(jq -r .prevHash '${file}'); printf '%s%s' "$prev" "$(jq -S -c '${JQ_FILTER}' '${file}')" | sha256sum`, { shell: "/bin/bash" }).toString();
    expect(out.split(" ")[0]).toBe(real("latest.json").hash);
  });
});
