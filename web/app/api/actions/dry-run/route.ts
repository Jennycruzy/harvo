import { actionError, actionJson, actionOptions, icon } from "@/lib/server/actions";
import { cgClient, rpc } from "@/lib/server/clients";
import { dryRun } from "@/lib/server/dryrun";
import { allow, clientIp } from "@/lib/server/ratelimit";
import { origin } from "@/lib/server/actions";

export const OPTIONS = actionOptions;
export const maxDuration = 60;

/** Read-only Action: shows a simulated harvest in plain words and links to the dry run page. It never asks anyone to sign. */
export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  if (!allow(`blinkdry:${clientIp(req)}`, 10)) return actionError("Too many requests. Wait a minute.", 429);
  try {
    const r = await dryRun(rpc(), cgClient(), wallet);
    const page = `${origin(req)}/app/dry-run?wallet=${r.wallet}`;
    const q = r.harvest?.quote;
    const description = r.picked && r.outcome
      ? `SIMULATED, NOTHING SENT. ${r.picked.symbol} is down ${r.picked.lossPct}% against average cost. ${r.outcome.sentence}${q ? ` Round trip cost ${q.costPct.toFixed(2)}%.` : ""} Data by CoinGecko.`
      : "SIMULATED, NOTHING SENT. No coin in this wallet is both below its average cost and eligible. Data by CoinGecko.";
    return actionJson({
      type: "action",
      icon: icon(req),
      title: "Harvo dry run",
      description,
      label: "Open the full simulation",
      disabled: true,
      links: { actions: [{ type: "external-link", label: "Open the full simulation", href: page }] },
    });
  } catch (e) {
    const m = (e as Error).message;
    return actionError(m.startsWith("That is not") ? m : "Could not simulate right now.", m.startsWith("That is not") ? 400 : 502);
  }
}
