import { actionError, actionJson, actionOptions, icon } from "@/lib/server/actions";
import { rpc } from "@/lib/server/clients";
import { buildGrant } from "@/lib/server/grant";
import { grantFromQuery, planError } from "@/lib/server/blink";

export const OPTIONS = actionOptions;

export function GET(req: Request) {
  const u = new URL(req.url);
  return actionJson({
    type: "action",
    icon: icon(req),
    title: "Top up your Harvo harvest budget",
    description: "Selling uses up the budget and buying back does not restore it. This sets a fresh budget on the chosen coins. It replaces the earlier permission on the same coin. Not tax advice.",
    label: "Top up",
    links: { actions: [{ type: "transaction", label: "Top up", href: `${u.pathname}?${u.searchParams.toString()}` }] },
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
      message: `New budget: ${built.maxMoves.map((m) => `${m.units} ${m.symbol}`).join(", ")}`,
      links: { next: { type: "post", href: `/api/actions/grant/confirm?${u.searchParams.toString()}` } },
    });
  } catch (e) {
    return actionError(planError(e) ?? "Could not build the top up right now.", planError(e) ? 400 : 502);
  }
}
