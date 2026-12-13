import { PublicKey } from "@solana/web3.js";
import { rpc } from "@/lib/server/clients";
import { buildGrant, type GrantRequest } from "@/lib/server/grant";
import { fail, json, limited } from "@/lib/server/http";

export async function POST(req: Request) {
  const blocked = limited(req, "grant", 20);
  if (blocked) return blocked;
  try {
    const body = (await req.json()) as GrantRequest;
    new PublicKey(body.owner);
    return json(await buildGrant(rpc(), body));
  } catch (e) {
    if ((e as Error).message && /^(Pick|Threshold|Minimum|Cost|Budget|You hold|Too many|Could not price)/.test((e as Error).message)) return json({ error: (e as Error).message }, 400);
    return fail(e);
  }
}
