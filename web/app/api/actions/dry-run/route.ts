import { pctText } from "@agent/pct";
import { dryRunAskActions, dryRunInline } from "@agent/actions";
import { actionError, actionJson, actionOptions, icon, origin } from "@/lib/server/actions";
import { cgClient, rpc } from "@/lib/server/clients";
import { dryRun, noneCanHarvest } from "@/lib/server/dryrun";
import { allow, clientIp } from "@/lib/server/ratelimit";
import { resetsFor } from "@/lib/server/resets";

export const OPTIONS = actionOptions;
export const maxDuration = 60;

async function summary(req: Request, wallet: string) {
  const r = await dryRun(rpc(), cgClient(), wallet, undefined, undefined, await resetsFor(wallet.trim()));
  const q = r.harvest?.quote;
  const description = r.picked && r.outcome && !r.canHarvest
    ? `SIMULATED, NOTHING SENT. ${noneCanHarvest(r.tried)} Data by CoinGecko.`
    : r.picked && r.outcome
    ? `SIMULATED, NOTHING SENT. ${r.picked.symbol} is down ${r.picked.lossPct}% against average cost. ${r.outcome.sentence}${q ? ` Round trip cost ${pctText(q.costPct)}.` : ""} Data by CoinGecko.`
    : "SIMULATED, NOTHING SENT. No coin in this wallet is both below its average cost and eligible. Data by CoinGecko.";
  return { description, page: `${origin(req)}/app/dry-run?wallet=${r.wallet}` };
}

const failure = (e: unknown) => {
  const m = (e as Error).message;
  return actionError(m.startsWith("That is not") ? m : "Could not simulate right now.", m.startsWith("That is not") ? 400 : 502);
};

/**
 * Read-only Action. With no wallet in the link it asks for one; with a wallet it shows the simulated
 * result in plain words and links to the dry run page. It never asks anyone to sign.
 */
export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet");
  if (!wallet) {
    return actionJson({
      type: "action",
      icon: icon(req),
      title: "Harvo dry run",
      description: "Paste any Solana wallet address. Harvo simulates a harvest on mainnet and shows the result. SIMULATED, NOTHING SENT. You are never asked to sign.",
      label: "Simulate",
      links: { actions: dryRunAskActions("/api/actions/dry-run") },
    });
  }
  if (!allow(`blinkdry:${clientIp(req)}`, 10)) return actionError("Too many requests. Wait a minute.", 429);
  try {
    const s = await summary(req, wallet);
    return actionJson({
      type: "action",
      icon: icon(req),
      title: "Harvo dry run",
      description: s.description,
      label: "Open the full simulation",
      disabled: true,
      links: { actions: [{ type: "external-link", label: "Open the full simulation", href: s.page }] },
    });
  } catch (e) {
    return failure(e);
  }
}

/** The "post" step of the wallet form: runs the simulation and returns the result as the next action. */
export async function POST(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  if (!allow(`blinkdry:${clientIp(req)}`, 10)) return actionError("Too many requests. Wait a minute.", 429);
  try {
    return actionJson(dryRunInline(icon(req), await summary(req, wallet.trim())));
  } catch (e) {
    return failure(e);
  }
}
