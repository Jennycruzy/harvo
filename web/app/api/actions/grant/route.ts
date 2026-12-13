import { grantActions } from "@agent/actions";
import { actionError, actionJson, actionOptions, icon } from "@/lib/server/actions";
import { rpc } from "@/lib/server/clients";
import { buildGrant } from "@/lib/server/grant";
import { grantFromQuery, planError } from "@/lib/server/blink";

export const OPTIONS = actionOptions;

export function GET(req: Request) {
  const u = new URL(req.url);
  const multiple = u.searchParams.get("multiple") ?? "1";
  const href = `${u.pathname}?${u.searchParams.toString()}`;
  return actionJson({
    type: "action",
    icon: icon(req),
    title: "Give Harvo a capped permission",
    description: u.searchParams.get("coins") ? `Sign one permission that lets the Harvo agent sell and buy back your chosen coins in one transaction, up to ${multiple}× your current holding of each. It can move nothing else. You can revoke it any time. Not tax advice.` : "Sign one permission on your coins that are below your average cost, up to five of them. It lets the Harvo agent sell and buy back each in one transaction, up to your budget of the holding. It can move nothing else. You can revoke it any time. Not tax advice.",
    label: "Sign the permission",
    links: { actions: grantActions(href, "Sign the permission") },
  });
}

export async function POST(req: Request) {
  try {
    const { account } = (await req.json()) as { account: string };
    const u = new URL(req.url);
    const built = await buildGrant(rpc(), await grantFromQuery(u.searchParams, account));
    return actionJson({
      type: "transaction",
      transaction: built.transaction,
      message: `Permission for ${built.maxMoves.map((m) => `up to ${m.units} ${m.symbol}`).join(", ")}`,
    });
  } catch (e) {
    return actionError(planError(e) ?? "Could not build the permission right now.", planError(e) ? 400 : 502);
  }
}
