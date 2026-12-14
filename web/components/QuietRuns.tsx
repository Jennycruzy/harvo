import Link from "next/link";
import { ReceiptLink } from "./ReceiptLink";
import { quietLine, quietWord } from "@agent/runlines";
import type { RunFile } from "@agent/record";
import type { Receipt } from "@agent/receipts";
import { solscanTx } from "@/lib/format";

const hhmm = (iso: string) => iso.slice(11, 16);
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Checks where nothing happened, one line each. The newest group is open; older ones are folded under their day. */
export function QuietRuns({ day, runs, open, receipts }: { day: string; runs: RunFile[]; open: boolean; receipts: Map<number, Receipt> }) {
  const first = runs[runs.length - 1]!;
  const last = runs[0]!;
  return (
    <details className="card-line" open={open} data-quiet-group>
      <summary className="cursor-pointer font-semibold">
        {dayLabel(day)}: {runs.length} {runs.length === 1 ? "check" : "checks"}, {quietWord(runs)}
        <span className="ml-2 text-sm font-normal text-muted">{hhmm(first.slot)} to {hhmm(last.slot)} UTC</span>
      </summary>
      <ul className="mt-2 divide-y divide-line text-sm">
        {runs.map((r) => (
          <li key={r.n} className="flex flex-wrap items-center gap-x-2 py-2">
            <span className="num text-muted">{hhmm(r.slot)} UTC</span>
            <Link href={`/app/runs/${r.n}`}>Run {r.n}</Link>
            <span>{quietLine(r)}</span>
            <ReceiptLink r={receipts.get(r.n)} className="ml-auto" />
          </li>
        ))}
      </ul>
    </details>
  );
}
