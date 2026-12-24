import { AGENT_ADDRESS } from "@agent/constants";
import { MemoList } from "@agent/memolist";
import { mapLimit } from "@agent/pool";
import { rpc } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";

const SIG = /^[1-9A-HJ-NP-Za-km-z]{60,100}$/;
const MAX_ITEMS = 40;
/** A receipt that carries its hash stays that way, so a match is remembered. */
const matched = new Set<string>();
const listed = new MemoList(AGENT_ADDRESS);

/** Do these transactions' memos carry these run hashes? Items are {sig, n, hash}; the answer is one {found, matches} per item, in order. Read from the chain, nothing else is returned. */
export async function POST(req: Request) {
  const blocked = limited(req, "receipts", 60);
  if (blocked) return blocked;
  try {
    const body = (await req.json()) as { items?: Array<{ sig?: string; n?: number; hash?: string }> };
    const items = body.items ?? [];
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) return json({ error: "Bad request." }, 400);
    for (const i of items) if (!i.sig || !SIG.test(i.sig) || !Number.isInteger(i.n) || !/^[0-9a-f]{64}$/.test(i.hash ?? "")) return json({ error: "Bad request." }, 400);
    const results = await mapLimit(items, 8, async (i) => {
      const key = `${i.sig}|${i.n}|${i.hash}`;
      if (matched.has(key)) return { found: true, matches: true };
      const memo = await listed.memoOf(rpc(), i.sig!).catch(() => undefined);
      if (memo?.includes(`harvo run ${i.n} ${i.hash}`)) {
        matched.add(key);
        return { found: true, matches: true };
      }
      // Not in the list, or with other words: the transaction itself decides.
      const tx = await rpc().getTransaction(i.sig!, { maxSupportedTransactionVersion: 1, commitment: "confirmed" });
      const logs = tx?.meta?.logMessages ?? [];
      const matches = logs.join("\n").includes(`harvo run ${i.n} ${i.hash}`);
      const found = Boolean(tx) && !tx?.meta?.err;
      if (found && matches) matched.add(key);
      return { found, matches };
    });
    return json({ results });
  } catch (e) {
    return fail(e);
  }
}
