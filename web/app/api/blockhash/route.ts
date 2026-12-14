import { rpc } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";

/** A fresh blockhash from the same RPC that relays, so a transaction is stamped just before the wallet opens. */
export async function GET(req: Request) {
  const blocked = limited(req, "blockhash", 30);
  if (blocked) return blocked;
  try {
    const { blockhash, lastValidBlockHeight } = await rpc().getLatestBlockhash("confirmed");
    return json({ blockhash, lastValidBlockHeight });
  } catch (e) {
    return fail(e);
  }
}
