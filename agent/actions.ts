import { AGENT_ADDRESS } from "./constants.js";

export const NONE_BELOW_COST = "None of your coins are below your average cost right now. Try the dry run.";
export const NO_PERMISSION = "The agent holds no permission on your coins, so there is nothing to revoke.";

export interface PickRow {
  mint: string;
  symbol: string;
  eligible: boolean;
  lossUsd: number;
}

/** The coins a grant link should cover when the link names none: eligible ones, biggest loss first, at most five. */
export function pickGrantCoins(rows: PickRow[], max = 5): Array<{ mint: string; symbol: string }> {
  return rows
    .filter((r) => r.eligible && r.lossUsd > 0)
    .sort((a, b) => b.lossUsd - a.lossUsd)
    .slice(0, max)
    .map((r) => ({ mint: r.mint, symbol: r.symbol.replace(/^\$/, "") }));
}

export interface ParsedTokenAccount {
  mint: string;
  delegate: string | null;
  delegatedAmount: string;
}

/** Mints where the agent holds the permission right now. */
export function agentDelegations(accounts: ParsedTokenAccount[], agent = AGENT_ADDRESS): string[] {
  return [...new Set(accounts.filter((a) => a.delegate === agent && BigInt(a.delegatedAmount || "0") > 0n).map((a) => a.mint))];
}

export interface LinkedAction {
  type: "transaction" | "post" | "external-link";
  label: string;
  href: string;
  parameters?: Array<Record<string, unknown>>;
}

/** Adds a budget choice when the link did not set one. The wallet fills {multiple} in. */
export function grantActions(pathAndQuery: string, label: string): LinkedAction[] {
  const [path, query = ""] = pathAndQuery.split("?");
  const q = new URLSearchParams(query);
  if (q.has("multiple")) return [{ type: "transaction", label, href: pathAndQuery }];
  const rest = q.toString();
  return [
    {
      type: "transaction",
      label,
      href: `${path}?${rest ? rest + "&" : ""}multiple={multiple}`,
      parameters: [
        {
          type: "select",
          name: "multiple",
          label: "Budget, times your position",
          required: true,
          options: [
            { label: "1×", value: "1", selected: true },
            { label: "2×", value: "2" },
            { label: "3×", value: "3" },
          ],
        },
      ],
    },
  ];
}

/** Dry-run link with no wallet: asks for one, then posts it. Never asks for a signature. */
export function dryRunAskActions(path: string): LinkedAction[] {
  return [
    {
      type: "post",
      label: "Simulate",
      href: `${path}?wallet={wallet}`,
      parameters: [{ type: "text", name: "wallet", label: "Any Solana wallet address", required: true }],
    },
  ];
}

export interface DryRunSummary {
  description: string;
  page: string;
}

/** Result shown after the wallet address is submitted: plain text plus a link to the full page. */
export function dryRunInline(icon: string, s: DryRunSummary) {
  return {
    type: "post",
    links: {
      next: {
        type: "inline",
        action: {
          type: "action",
          icon,
          title: "Harvo dry run",
          description: s.description,
          label: "Open the full simulation",
          links: { actions: [{ type: "external-link", label: "Open the full simulation", href: s.page }] },
        },
      },
    },
  };
}

/** dial.to link for an action URL. */
export const dialUrl = (actionUrl: string): string => `https://dial.to/?action=${encodeURIComponent(`solana-action:${actionUrl}`)}`;
