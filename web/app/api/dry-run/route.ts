import { MAX_COST_PCT } from "@agent/limits";
import { cgClient, rpc } from "@/lib/server/clients";
import { dryRun, reasonOptions } from "@/lib/server/dryrun";
import { fail, json, limited } from "@/lib/server/http";
import { resetsFor } from "@/lib/server/resets";

export const maxDuration = 60;

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  const blocked = limited(req, "dryrun", 10);
  if (blocked) return blocked;
  try {
    return json(await dryRun(rpc(), cgClient(), wallet, undefined, reasonOptions(), await resetsFor(wallet.trim()), undefined, MAX_COST_PCT));
  } catch (e) {
    return fail(e);
  }
}
