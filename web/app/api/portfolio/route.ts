import { cgClient, rpc } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";
import { portfolio } from "@/lib/server/portfolio";

export const maxDuration = 60;

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  const blocked = limited(req, "portfolio", 20);
  if (blocked) return blocked;
  try {
    return json(await portfolio(rpc(), cgClient(), wallet));
  } catch (e) {
    return fail(e);
  }
}
