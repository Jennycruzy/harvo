import { smallDecimals, unitsShort } from "@agent/units";
import { pctText } from "@agent/pct";
export const usd = (n: number | string | null | undefined, dp = 2): string => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "unknown";
  const abs = Math.abs(v);
  // Under a cent, four significant digits, so a 7.9% fall on a tiny price still shows as a change.
  const d = abs > 0 && abs < 0.01 ? smallDecimals(abs) : dp;
  return (v < 0 ? "-" : "") + "$" + abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
};

export const units = (n: number): string => unitsShort(n);

export const short = (a: string): string => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
export const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}`;
export const solscanAcct = (a: string) => `https://solscan.io/account/${a}`;

export const utcStamp = (iso: string): string => {
  const d = new Date(iso);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
};

/** "24 Dec 2026, 16:25 UTC" */
export const utcDay = (iso: string): string => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}, ${d.toISOString().slice(11, 16)} UTC`;
};

export type ChipKind = "green" | "grey" | "red" | "amber";

export function chipFor(code: string): { kind: ChipKind; label: string } {
  if (code === "REBOUGHT") return { kind: "green", label: "Bought back" };
  if (code === "REBUY_SCHEDULED") return { kind: "grey", label: "Buy back scheduled" };
  if (code === "REBUY_BLOCKED") return { kind: "amber", label: "Buy back blocked" };
  if (code === "HARVESTED") return { kind: "green", label: "Harvested" };
  if (code === "WOULD_HARVEST") return { kind: "amber", label: "Simulated" };
  if (code === "PENDING" || code === "MISSED") return { kind: "amber", label: code === "MISSED" ? "Missed slot" : "Pending" };
  if (code === "FAILED_RPC" || code === "DROPPED" || code.startsWith("SIM_FAILED")) return { kind: "red", label: code.startsWith("SIM_FAILED") ? "Check failed" : code === "DROPPED" ? "Dropped" : "Network error" };
  const labels: Record<string, string> = {
    NOTHING_TO_DO: "Nothing to do",
    BELOW_MIN_LOSS: "Loss too small",
    COST_ABOVE_LIMIT: "Cost too high",
    COST_VS_LOSS: "Loss too small for the cost",
    NO_ROUTE: "No swap route",
    NOT_TRADABLE: "Not tradable",
    PRICE_GAP: "Price gap",
    SIZE_CAP: "Too big for pool",
    SAFETY_CHECK: "Token check",
    COST_UNKNOWN: "Cost unknown",
    BUDGET_SPENT: "Budget used",
    DELEGATE_REPLACED: "Permission replaced",
    REVOKED: "Revoked",
    ALREADY_TODAY: "Done today",
    TOKEN2022_UNSUPPORTED: "Unsupported token",
  };
  return { kind: "grey", label: labels[code] ?? code };
}

/** The chip for a harvest that was only sent: what the chain says decides it, not the code in the record. */
export function chipForState(code: string, state?: string | null): { kind: ChipKind; label: string } {
  if (code === "PENDING" && state === "did_not_land") return { kind: "grey", label: "Did not land" };
  if (code === "PENDING" && state === "landed") return { kind: "green", label: "Landed" };
  return chipFor(code);
}

/** Up to six decimals, no trailing zeros, thousands separators. */
export const exact = (n: number): string => {
  if (!Number.isFinite(n)) return "unknown";
  const s = n.toLocaleString("en-US", { maximumFractionDigits: 6 });
  return s;
};

export const rawUnits = (raw: string | number | bigint | null | undefined, decimals: number): number | null => {
  if (raw === null || raw === undefined || raw === "") return null;
  return Number(raw) / 10 ** decimals;
};

export const sol = (lamports: string | number): string => `${exact(Number(lamports) / 1e9)} SOL`;

export const pct2 = (n: number | string | null | undefined): string => (Number.isFinite(Number(n)) ? pctText(Number(n)) : "unknown");
