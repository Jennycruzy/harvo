import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buybackKeyFor, readBuybackKey } from "../agent/buybackkey.js";

const dir = mkdtempSync(join(tmpdir(), "harvo-key-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const file = (text: string) => { const p = join(dir, "key"); writeFileSync(p, text, { mode: 0o600 }); return p; };
const key = Keypair.generate();
const secret = bs58.encode(key.secretKey);
const address = key.publicKey.toBase58();

describe("the buyback key file", () => {
  it("reads the key a wallet app exports, with quotes, spaces or line ends of any kind, and a number list", () => {
    for (const t of [`BUYBACK_PRIVATE_KEY=${secret}\n`, `# note\r\nBUYBACK_PRIVATE_KEY= "${secret}" \r\n`, secret, JSON.stringify([...key.secretKey])])
      expect(readBuybackKey(file(t)).publicKey.toBase58()).toBe(address);
  });
  it("never repeats what the file holds when it is wrong", () => {
    const wrong = [`BUYBACK_PRIVATE_KEY=${secret.slice(0, -9)}`, `BUYBACK_PRIVATE_KEY=[${secret}]`, "BUYBACK_PRIVATE_KEY=\n", `BUYBACK_PRIVATE_KEY=${secret}\nBUYBACK_PRIVATE_KEY=${secret}`, "BUYBACK_PRIVATE_KEY=twelve words are not a key"];
    for (const t of wrong) {
      let said = "";
      try { readBuybackKey(file(t)); } catch (e) { said = `${(e as Error).stack} ${String((e as Error).cause)}`; }
      expect(said).toContain("the buyback key file");
      expect(said).not.toContain(secret.slice(0, 6));
      expect(said).not.toContain("twelve");
    }
  });
  it("refuses a file others can read, one inside the app folder, and a key in the shared settings", () => {
    const p = file(`BUYBACK_PRIVATE_KEY=${secret}`);
    chmodSync(p, 0o644);
    expect(() => readBuybackKey(p)).toThrow("mode 600");
    chmodSync(p, 0o600);
    process.env.BUYBACK_PRIVATE_KEY = secret;
    try { expect(() => buybackKeyFor(p, address)).toThrow("its own file"); } finally { delete process.env.BUYBACK_PRIVATE_KEY; }
    const here = process.cwd();
    process.chdir(dir);
    try { expect(() => readBuybackKey(p)).toThrow("outside the app folder"); } finally { process.chdir(here); }
  });
  it("refuses any wallet but the one named, and refuses before one is named", () => {
    const p = file(`BUYBACK_PRIVATE_KEY=${secret}`);
    expect(buybackKeyFor(p, address).publicKey.toBase58()).toBe(address);
    expect(() => buybackKeyFor(p, Keypair.generate().publicKey.toBase58())).toThrow("another wallet");
    expect(() => buybackKeyFor(p, null)).toThrow("no buyback wallet");
  });
});
