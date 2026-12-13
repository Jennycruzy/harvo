import { PublicKey } from "@solana/web3.js";
import { actionError, actionJson, actionOptions, icon } from "@/lib/server/actions";
import { rpc } from "@/lib/server/clients";
import { buildRevoke } from "@/lib/server/grant";
import { delegatedMints, planError } from "@/lib/server/blink";

export const OPTIONS = actionOptions;

export function GET(req: Request) {
  const u = new URL(req.url);
  return actionJson({
    type: "action",
    icon: icon(req),
    title: "Revoke Harvo's permission",
    description: "Removes the agent's permission on the chosen coins in one step. The agent sees it and stops for those coins.",
    label: "Revoke",
    links: { actions: [{ type: "transaction", label: "Revoke", href: `${u.pathname}?${u.searchParams.toString()}` }] },
  });
}

export async function POST(req: Request) {
  try {
    const { account } = (await req.json()) as { account: string };
    new PublicKey(account);
    let mints = (new URL(req.url).searchParams.get("coins") ?? "").split(",").filter(Boolean);
    // No coins named: revoke every coin where the agent holds the permission on this account.
    if (!mints.length) mints = await delegatedMints(account);
    if (mints.length > 5) return actionError("Pick between 1 and 5 coins.");
    mints.forEach((m) => new PublicKey(m));
    const built = await buildRevoke(rpc(), account, mints);
    return actionJson({ type: "transaction", transaction: built.transaction, message: "Permission removed" });
  } catch (e) {
    return actionError(planError(e) ?? "Could not build the revoke right now.", planError(e) ? 400 : 502);
  }
}
