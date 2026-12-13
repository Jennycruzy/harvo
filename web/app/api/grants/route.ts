import type { Settings } from "@agent/types";
import { fail, json, limited } from "@/lib/server/http";
import { RegisterError, storeSettings, verifyGrant } from "@/lib/server/register";

/** Registers a grant the owner already signed: checks it on chain, then stores the settings file the agent reads. */
export async function POST(req: Request) {
  const blocked = limited(req, "grants", 10);
  if (blocked) return blocked;
  try {
    const { settings, hash, grantSig } = (await req.json()) as { settings: Settings; hash: string; grantSig: string };
    await verifyGrant(settings, hash, grantSig);
    await storeSettings(settings, hash, grantSig);
    return json({ stored: true });
  } catch (e) {
    if (e instanceof RegisterError) return json({ error: e.message }, e.status);
    return fail(e);
  }
}
