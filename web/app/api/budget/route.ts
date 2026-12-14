import { topUpRequest } from "@agent/topup";
import { loadOwnerGrant, loadSpentCoins } from "@/lib/server/data";
import { fail, json, limited } from "@/lib/server/http";

/** Which of this wallet's watched coins have used up their budget, and the request that renews them. Read from the public record. */
export async function GET(req: Request) {
  const blocked = limited(req, "budget", 60);
  if (blocked) return blocked;
  try {
    const owner = new URL(req.url).searchParams.get("owner") ?? "";
    const [spent, grant] = await Promise.all([loadSpentCoins(owner), loadOwnerGrant(owner)]);
    return json({ spent, topUp: grant && spent.length ? topUpRequest(grant) : null, watched: grant?.settings.coins.map((c) => c.mint) ?? [] });
  } catch (e) {
    return fail(e);
  }
}
