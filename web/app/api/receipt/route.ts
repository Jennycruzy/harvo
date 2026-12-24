import { rpc } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";

/** Does this transaction's memo carry this run's hash? Read from the chain, nothing else is returned. */
export async function GET(req: Request) {
  const blocked = limited(req, "receipt", 120);
  if (blocked) return blocked;
  try {
    const q = new URL(req.url).searchParams;
    const sig = q.get("sig") ?? "";
    const n = Number(q.get("n"));
    const hash = q.get("hash") ?? "";
    if (!/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(sig) || !Number.isInteger(n) || !/^[0-9a-f]{64}$/.test(hash)) return json({ error: "Bad request." }, 400);
    const tx = await rpc().getTransaction(sig, { maxSupportedTransactionVersion: 1, commitment: "confirmed" });
    const logs = tx?.meta?.logMessages ?? [];
    return json({ found: Boolean(tx) && !tx?.meta?.err, matches: logs.join("\n").includes(`harvo run ${n} ${hash}`) });
  } catch (e) {
    return fail(e);
  }
}
