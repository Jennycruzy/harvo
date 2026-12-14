import { resetText } from "@agent/costreset";
import type { CostResetNote } from "@agent/portfolio";
import { usd } from "@/lib/format";

/** Which coins had their cost reset by a harvest, shown wherever a wallet's coins are listed. */
export function CostResetNotes({ notes }: { notes?: CostResetNote[] }) {
  if (!notes?.length) return null;
  return (
    <ul className="mt-3 space-y-1 text-sm text-muted" aria-label="Cost resets">
      {notes.map((n) => (
        <li key={n.mint}>
          <strong className="text-ink">{n.symbol}</strong>: {resetText(n)}. The cost now counts as {usd(n.avgCostUsd, 6)} per coin.
        </li>
      ))}
    </ul>
  );
}
