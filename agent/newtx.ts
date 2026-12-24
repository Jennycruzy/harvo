import { PublicKey, type ConfirmedSignatureInfo, type Connection, type ParsedTransactionWithMeta } from "@solana/web3.js";

const PAGE = 1000;
/** Past this many new transactions the oldest are left out, so a flood cannot hold a run up. */
const MOST = 5000;

/** Every signature that mentions the address since `last`, oldest first. With no `last`, only the newest page. */
export async function signaturesSince(c: Connection, address: string, last: string | null): Promise<ConfirmedSignatureInfo[]> {
  const out: ConfirmedSignatureInfo[] = [];
  for (let before: string | undefined; out.length < MOST; ) {
    const page = await c.getSignaturesForAddress(new PublicKey(address), { until: last ?? undefined, before, limit: PAGE }, "confirmed");
    out.push(...page);
    if (page.length < PAGE || last === null) break;
    before = page.at(-1)!.signature;
  }
  return out.reverse();
}

/** One transaction, "later" when Solana lists it but cannot show it yet, or null when it is of a kind this code cannot read. */
export async function readNewTx(c: Connection, s: Pick<ConfirmedSignatureInfo, "signature" | "blockTime">, now = Date.now()): Promise<ParsedTransactionWithMeta | "later" | null> {
  try {
    const tx = await c.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 1, commitment: "confirmed" });
    if (tx) return tx;
    // Listed but still missing after ten minutes: it is not coming, and must not block the ones behind it.
    return s.blockTime && now - s.blockTime * 1000 > 600_000 ? null : "later";
  } catch (e) {
    // Anyone can mention the address in a transaction of a newer kind; it is passed over, never a reason to stop.
    if ((e as { code?: number }).code === -32015 || /Transaction version .* is not supported/.test(String((e as Error).message))) return null;
    throw e;
  }
}

/** Whether a listed transaction can be a permission. The list carries the memo, so one with another memo need not be read; one listed without is. */
export const mayBeGrant = (s: Pick<ConfirmedSignatureInfo, "err" | "memo">): boolean => !s.err && (!s.memo || s.memo.includes("harvo grant "));
