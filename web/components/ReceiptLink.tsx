import type { Receipt } from "@agent/receipts";
import { solscanTx } from "@/lib/format";

/** The link to a run's receipt memo. A memo that never landed is not linked: the repair that carries the same hash is, and it says so. */
export function ReceiptLink({ r, className = "" }: { r?: Receipt; className?: string }) {
  if (!r || r.kind === "none" || !r.sig) return <span className={`text-muted ${className}`}>no receipt</span>;
  return (
    <span className={className}>
      <a href={solscanTx(r.sig)} target="_blank" rel="noreferrer">receipt ↗</a>
      {r.kind === "repair" ? <span className="text-muted"> · posted again by run {r.by}</span> : null}
    </span>
  );
}
