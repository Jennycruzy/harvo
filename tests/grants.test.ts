import { Keypair, PublicKey } from "@solana/web3.js";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ata } from "../agent/build.js";
import { AGENT_ADDRESS, TOKEN_PROGRAM, USDC_MINT } from "../agent/constants.js";
import { encodeGrantMemo, scanGrants, settingsFromGrant, type ApprovalInfo } from "../agent/grants.js";
import { settingsHash } from "../agent/hash.js";
import type { CoinSetting, Settings } from "../agent/types.js";

const owner = Keypair.generate().publicKey.toBase58();
const mintA = Keypair.generate().publicKey.toBase58();
const mintB = Keypair.generate().publicKey.toBase58();
const accountOf = (m: string, o = owner) => ata(new PublicKey(m), new PublicKey(o), new PublicKey(TOKEN_PROGRAM)).toBase58();

const coin = (mint: string, symbol: string, over: Partial<CoinSetting> = {}): CoinSetting => ({ mint, symbol, decimals: 6, ata: accountOf(mint), budget: "5000000", pack: "same", ...over });
const settings = (coins: CoinSetting[]): Settings => ({ owner, coins, thresholdPct: 10, minLossUsd: 1, maxCostPct: 1, country: "US" });
const approvalsFor = (s: Settings): ApprovalInfo[] => s.coins.map((c) => ({ source: c.ata, mint: c.mint, delegate: AGENT_ADDRESS, authority: owner, amount: c.budget, decimals: c.decimals }));

describe("grant memo", () => {
  it("round-trips: the settings are rebuilt from the memo and the approvals", () => {
    const s = settings([coin(mintA, "WIF"), coin(mintB, "BONK", { pack: "twin", twinMint: mintA, twinDecimals: 6 })]);
    const back = settingsFromGrant(owner, encodeGrantMemo(s), approvalsFor(s));
    expect(back?.settings).toEqual(s);
    expect(back?.hash).toBe(settingsHash(s));
  });

  it("ignores the USDC permission of the 31-day pack", () => {
    const s = settings([coin(mintA, "WIF", { pack: "wait31" })]);
    const usdc: ApprovalInfo = { source: accountOf(USDC_MINT), mint: USDC_MINT, delegate: AGENT_ADDRESS, authority: owner, amount: "1170000", decimals: 6 };
    expect(settingsFromGrant(owner, encodeGrantMemo(s), [...approvalsFor(s), usdc])?.settings).toEqual(s);
  });

  it("fits five coins with twins inside the memo limit", () => {
    const coins = Array.from({ length: 5 }, (_, i) => coin(Keypair.generate().publicKey.toBase58(), `SYM${i}`, { pack: "twin", twinMint: mintA, twinDecimals: 6 }));
    expect(Buffer.byteLength(encodeGrantMemo(settings(coins)))).toBeLessThanOrEqual(500);
  });

  it("is refused when the approvals do not match the memo", () => {
    const s = settings([coin(mintA, "WIF")]);
    const memo = encodeGrantMemo(s);
    const other = Keypair.generate().publicKey.toBase58();
    expect(settingsFromGrant(owner, memo, [{ ...approvalsFor(s)[0]!, amount: "999" }])).toBeNull();
    expect(settingsFromGrant(owner, memo, [{ ...approvalsFor(s)[0]!, delegate: other }])).toBeNull();
    expect(settingsFromGrant(owner, memo, [{ ...approvalsFor(s)[0]!, authority: other }])).toBeNull();
    expect(settingsFromGrant(owner, memo, [{ ...approvalsFor(s)[0]!, source: accountOf(mintA, other) }])).toBeNull();
    expect(settingsFromGrant(owner, memo, [])).toBeNull();
  });

  it("is refused when the memo hash was altered", () => {
    const s = settings([coin(mintA, "WIF")]);
    const memo = encodeGrantMemo(s).replace(/grant [0-9a-f]/, (m) => m.slice(0, -1) + (m.endsWith("0") ? "1" : "0"));
    expect(settingsFromGrant(owner, memo, approvalsFor(s))).toBeNull();
  });

  it("is refused when someone else signed it (a memo cannot name another owner's wallet)", () => {
    const s = settings([coin(mintA, "WIF")]);
    const thief = Keypair.generate().publicKey.toBase58();
    expect(settingsFromGrant(thief, encodeGrantMemo(s), approvalsFor(s))).toBeNull();
  });
});

describe("scanGrants", () => {
  let root = "";
  afterEach(() => root && rmSync(root, { recursive: true, force: true }));

  it("writes the owner file for a valid grant, skips the rest and remembers where it stopped", async () => {
    root = mkdtempSync(join(tmpdir(), "harvo-g-"));
    const s = settings([coin(mintA, "WIF")]);
    const parsedTx = (memo: string, approvals: ApprovalInfo[], signer = owner) => ({
      meta: { err: null },
      transaction: { message: { accountKeys: [{ pubkey: new PublicKey(signer) }], instructions: [
        ...approvals.map((a) => ({ programId: new PublicKey(TOKEN_PROGRAM), parsed: { type: "approveChecked", info: { source: a.source, mint: a.mint, delegate: a.delegate, authority: a.authority, tokenAmount: { amount: a.amount, decimals: a.decimals } } } })),
        { programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"), parsed: memo },
      ] } },
    });
    const txs: Record<string, unknown> = {
      good: parsedTx(encodeGrantMemo(s), approvalsFor(s)),
      bad: parsedTx(encodeGrantMemo(s), approvalsFor(s).map((a) => ({ ...a, amount: "1" }))),
      harvest: parsedTx("harvo harvest WIF", []),
    };
    const c = { getSignaturesForAddress: async () => [{ signature: "harvest", err: null }, { signature: "bad", err: null }, { signature: "good", err: null }], getParsedTransaction: async (sig: string) => txs[sig] } as never;
    const r = await scanGrants(c, root);
    expect(r.found).toEqual([owner]);
    const file = JSON.parse(readFileSync(join(root, "owners", `${owner}.json`), "utf8"));
    expect(file).toMatchObject({ hash: settingsHash(s), grantSig: "good" });
    expect(JSON.parse(readFileSync(join(root, "state", "grant-scan.json"), "utf8")).lastSignature).toBe("harvest");
    expect(existsSync(join(root, "owners", "undefined.json"))).toBe(false);
  });
});
