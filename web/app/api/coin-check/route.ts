import { checkCoin } from "@/lib/server/dryrun";
import { cgClient, rpc } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";
import { resetsFor } from "@/lib/server/resets";

export const maxDuration = 60;

/** Can this coin be harvested, and what would it cost in dollars? Simulated, nothing sent. */
export async function GET(req: Request) {
  const blocked = limited(req, "coin-check", 20);
  if (blocked) return blocked;
  try {
    const q = new URL(req.url).searchParams;
    const wallet = (q.get("wallet") ?? "").trim();
    const r = await checkCoin(rpc(), cgClient(), wallet, q.get("mint") ?? "", await resetsFor(wallet));
    return r ? json(r) : json({ error: "This coin is not below cost in this wallet." }, 404);
  } catch (e) {
    return fail(e);
  }
}
