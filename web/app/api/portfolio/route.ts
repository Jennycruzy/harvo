import { cgClient, rpc } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";
import { portfolio } from "@/lib/server/portfolio";
import { resetsFor } from "@/lib/server/resets";

export const maxDuration = 60;

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  const blocked = limited(req, "portfolio", 20);
  if (blocked) return blocked;
  try {
    return json(await portfolio(rpc(), cgClient(), wallet, 8, await resetsFor(wallet.trim())));
  } catch (e) {
    return fail(e);
  }
}
