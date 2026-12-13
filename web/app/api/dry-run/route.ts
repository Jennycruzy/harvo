import { cgClient, rpc } from "@/lib/server/clients";
import { dryRun } from "@/lib/server/dryrun";
import { fail, json, limited } from "@/lib/server/http";

export const maxDuration = 60;

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  const blocked = limited(req, "dryrun", 10);
  if (blocked) return blocked;
  try {
    return json(await dryRun(rpc(), cgClient(), wallet));
  } catch (e) {
    return fail(e);
  }
}
