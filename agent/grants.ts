import { PublicKey, type Connection, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ata } from "./build.js";
import { AGENT_ADDRESS, MEMO_PROGRAM, TOKEN_PROGRAM, USDC_MINT } from "./constants.js";
import { settingsHash } from "./hash.js";
import { mayBeGrant, readNewTx, signaturesSince } from "./newtx.js";
import type { CoinSetting, Pack, Settings } from "./types.js";

export const MAX_MEMO_BYTES = 500;
const PACK_CODE: Record<Pack, string> = { same: "s", twin: "t", wait31: "w" };
const CODE_PACK: Record<string, Pack> = { s: "same", t: "twin", w: "wait31" };

/** Compact form of the settings that cannot be read from the approvals themselves. */
interface Compact {
  t: number;
  l: number;
  x: number;
  k: Settings["country"];
  c: Array<[string, string, string?, number?]>;
}

/** "harvo grant <hash> <json>": everything the agent needs, so it can read a grant straight from the chain. */
export function encodeGrantMemo(settings: Settings): string {
  const compact: Compact = {
    t: settings.thresholdPct,
    l: settings.minLossUsd,
    x: settings.maxCostPct,
    k: settings.country,
    c: settings.coins.map((c) => (c.twinMint ? [c.symbol, PACK_CODE[c.pack], c.twinMint, c.twinDecimals ?? 0] : [c.symbol, PACK_CODE[c.pack]])),
  };
  const text = `harvo grant ${settingsHash(settings)} ${JSON.stringify(compact)}`;
  if (Buffer.byteLength(text) > MAX_MEMO_BYTES) throw new Error("Too many coins or settings for one permission. Pick fewer coins.");
  return text;
}

export interface ApprovalInfo {
  source: string;
  mint: string;
  delegate: string;
  authority: string;
  amount: string;
  decimals: number;
}

/** Rebuilds the settings from the memo and the approvals, or returns null when they do not fit together. */
export function settingsFromGrant(owner: string, memoText: string, approvals: ApprovalInfo[], agent = AGENT_ADDRESS): { settings: Settings; hash: string } | null {
  const m = memoText.match(/^harvo grant ([0-9a-f]{64}) (\{.*\})$/);
  if (!m) return null;
  let compact: Compact;
  try {
    compact = JSON.parse(m[2]!) as Compact;
  } catch {
    return null;
  }
  const own = approvals.filter((a) => a.delegate === agent && a.authority === owner && a.mint !== USDC_MINT);
  if (!Array.isArray(compact.c) || compact.c.length === 0 || compact.c.length > 5 || own.length !== compact.c.length) return null;
  const coins: CoinSetting[] = [];
  for (const [i, row] of compact.c.entries()) {
    const a = own[i]!;
    const pack = CODE_PACK[row[1]];
    if (!pack || a.source !== ata(new PublicKey(a.mint), new PublicKey(owner), new PublicKey(TOKEN_PROGRAM)).toBase58()) {
      // Token-2022 accounts derive from another program; try that before giving up.
      const alt = ata(new PublicKey(a.mint), new PublicKey(owner), new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb")).toBase58();
      if (!pack || a.source !== alt) return null;
    }
    const coin: CoinSetting = { mint: a.mint, symbol: String(row[0]), decimals: a.decimals, ata: a.source, budget: a.amount, pack };
    if (row[2]) {
      coin.twinMint = row[2];
      coin.twinDecimals = row[3] ?? 0;
    }
    coins.push(coin);
  }
  const settings: Settings = { owner, coins, thresholdPct: compact.t, minLossUsd: compact.l, maxCostPct: compact.x, country: compact.k };
  const hash = settingsHash(settings);
  return m[1] === hash ? { settings, hash } : null;
}

/** Memo text and approvals of a parsed transaction, with the first signer as the owner. */
export function readGrantTx(tx: ParsedTransactionWithMeta): { owner: string; memo: string; approvals: ApprovalInfo[] } | null {
  if (!tx.meta || tx.meta.err) return null;
  const owner = tx.transaction.message.accountKeys[0]?.pubkey.toBase58();
  if (!owner) return null;
  let memo = "";
  const approvals: ApprovalInfo[] = [];
  for (const ix of tx.transaction.message.instructions) {
    if (ix.programId.equals(MEMO_PROGRAM) && "parsed" in ix && typeof ix.parsed === "string") memo = ix.parsed;
    else if ("parsed" in ix && (ix.parsed as { type?: string }).type === "approveChecked") {
      // The chain names the signer "owner" in a parsed approveChecked; "authority" is kept for older parsers.
      const p = (ix.parsed as { info: { source: string; mint: string; delegate: string; owner?: string; authority?: string; multisigOwner?: string; multisigAuthority?: string; tokenAmount: { amount: string; decimals: number } } }).info;
      approvals.push({ source: p.source, mint: p.mint, delegate: p.delegate, authority: p.owner ?? p.authority ?? p.multisigOwner ?? p.multisigAuthority ?? "", amount: p.tokenAmount.amount, decimals: p.tokenAmount.decimals });
    }
  }
  return memo ? { owner, memo, approvals } : null;
}

interface ScanState {
  lastSignature: string | null;
}

const statePath = (root: string) => join(root, "state", "grant-scan.json");

export interface ScanResult {
  found: string[];
  checked: number;
}

/**
 * Reads new grants from the chain: every transaction that mentions the agent since the last scan.
 * A grant counts only when the owner signed it, the approvals name the agent, and the memo's hash matches.
 * Writes owners/<owner>.json; later grants replace earlier ones.
 */
export async function scanGrants(c: Connection, root: string, agent = AGENT_ADDRESS): Promise<ScanResult> {
  const sp = statePath(root);
  const state: ScanState = existsSync(sp) ? (JSON.parse(readFileSync(sp, "utf8")) as ScanState) : { lastSignature: null };
  const sigs = await signaturesSince(c, agent, state.lastSignature);
  let done = state.lastSignature;
  const result: ScanResult = { found: [], checked: sigs.length };
  for (const s of sigs) {
    const tx = mayBeGrant(s) ? await readNewTx(c, s) : null;
    // Not readable yet: stop here, so the next scan starts with this one instead of losing it.
    if (tx === "later") break;
    done = s.signature;
    const g = tx ? readGrantTx(tx) : null;
    if (!g || !g.memo.startsWith("harvo grant ")) continue;
    const parsed = settingsFromGrant(g.owner, g.memo, g.approvals, agent);
    if (!parsed) continue;
    const dir = join(root, "owners");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${g.owner}.json`), JSON.stringify({ settings: parsed.settings, hash: parsed.hash, grantSig: s.signature }, null, 2) + "\n");
    result.found.push(g.owner);
  }
  if (done && done !== state.lastSignature) {
    mkdirSync(join(root, "state"), { recursive: true });
    writeFileSync(sp, JSON.stringify({ lastSignature: done } satisfies ScanState) + "\n");
  }
  return result;
}
