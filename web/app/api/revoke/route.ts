import { PublicKey } from "@solana/web3.js";
import { rpc } from "@/lib/server/clients";
import { buildRevoke } from "@/lib/server/grant";
import { fail, json, limited } from "@/lib/server/http";

export async function POST(req: Request) {
  const blocked = limited(req, "revoke", 20);
  if (blocked) return blocked;
  try {
    const { owner, mints } = (await req.json()) as { owner: string; mints: string[] };
    new PublicKey(owner);
    if (!Array.isArray(mints) || !mints.length || mints.length > 5) return json({ error: "Pick between 1 and 5 coins." }, 400);
    mints.forEach((m) => new PublicKey(m));
    return json(await buildRevoke(rpc(), owner, mints));
  } catch (e) {
    return fail(e);
  }
}
