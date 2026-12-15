import { chainSeen } from "@/lib/server/landing";
import { fail, json, limited } from "@/lib/server/http";

/** Is each of these transactions on chain? Returns only landed, failed, missing or unknown per signature. */
export async function GET(req: Request) {
  const blocked = limited(req, "landing", 120);
  if (blocked) return blocked;
  try {
    const sigs = (new URL(req.url).searchParams.get("sigs") ?? "").split(",").filter(Boolean);
    if (sigs.length === 0 || sigs.length > 256 || sigs.some((s) => !/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(s))) return json({ error: "Bad request." }, 400);
    return json(Object.fromEntries(await chainSeen(sigs)));
  } catch (e) {
    return fail(e);
  }
}
