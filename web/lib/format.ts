export const usd = (n: number | string | null | undefined, dp = 2): string => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "unknown";
  const abs = Math.abs(v);
  const d = abs > 0 && abs < 0.01 ? 6 : dp;
  return (v < 0 ? "-" : "") + "$" + abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
};

export const units = (n: number): string =>
  n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 2 : 6 });

export const short = (a: string): string => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
export const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}`;
export const solscanAcct = (a: string) => `https://solscan.io/account/${a}`;

export const utcStamp = (iso: string): string => {
  const d = new Date(iso);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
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

/** Rewrites the stored check details from base units into coin units and SOL. Unknown text is returned as it is. */
export function humanizeDetail(detail: string, decimals: number | null, symbol: string): string {
  let m = detail.match(/^owner balance (\d+) -> (\d+), needs at least (\d+)$/);
  if (m && decimals !== null) {
    const [a, b, c] = [m[1]!, m[2]!, m[3]!].map((x) => exact(Number(x) / 10 ** decimals));
    return `${a} -> ${b} ${symbol}, needs at least ${c}`;
  }
  m = detail.match(/^owner SOL (\d+) -> (\d+) lamports$/);
  if (m) return `owner SOL ${sol(m[1]!)} -> ${sol(m[2]!)}`;
  m = detail.match(/^agent paid (-?\d+) lamports, limit (\d+)$/);
  if (m) return `agent paid ${sol(m[1]!)}, limit ${sol(m[2]!)}`;
  m = detail.match(/^agent wSOL (\d+), agent coin account (.*)$/);
  if (m) return `agent wSOL ${m[1]}, agent coin account ${m[2]}`;
  return detail;
}

export const pct2 = (n: number | string | null | undefined): string => (Number.isFinite(Number(n)) ? Number(n).toFixed(2) + "%" : "unknown");
