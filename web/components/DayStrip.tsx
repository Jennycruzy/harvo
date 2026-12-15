import Link from "next/link";
import type { IndexEntry } from "@agent/record";
import { phoneSlots } from "@agent/daystrip";

const hhmm = (iso: string) => iso.slice(11, 16);

/** The last 48 checks (one day at one check per 30 minutes), drawn from the public run record. */
export function DayStrip({ runs }: { runs: IndexEntry[] }) {
  const last = runs.slice(-48);
  const empty = 48 - last.length;
  const harvests = last.filter((r) => r.harvested > 0).length;
  const receipts = last.filter((r) => r.memoSig).length;
  const missed = last.filter((r) => r.missed).length;
  // Phones show 24 slots: every harvest of the day first, then the newest checks.
  const onPhone = phoneSlots(last.map((r) => r.harvested > 0));
  const ph = (pos: number) => (onPhone.has(pos) ? "" : " ph-hide");
  return (
    <div>
      <div className="strip" role="group" aria-label={`The last ${last.length} checks: ${harvests} with a harvest, ${missed} missed, ${receipts} with a receipt on Solana.`}>
        {last.map((r, k) => {
          const kind = r.missed ? "missed" : r.harvested > 0 ? "harvest" : "ran";
          const isLast = k === last.length - 1;
          const label = `Run ${r.n}, ${hhmm(r.slot)} UTC: ${r.missed ? "missed" : r.harvested > 0 ? "harvest" : "checked, nothing to do"}${r.memoSig ? ", receipt on Solana" : ""}`;
          return (
            <Link key={r.n} href={`/app/runs/${r.n}`} title={label} aria-label={label}
              className={`slot ${kind}${isLast && kind === "ran" ? " cur" : ""}${r.memoSig ? " rcpt" : ""}${ph(k)}`} style={{ ["--i" as string]: k }} />
          );
        })}
        {Array.from({ length: empty }, (_, k) => (
          <span key={`e${k}`} aria-hidden="true" className={`slot${ph(last.length + k)}`} style={{ ["--i" as string]: last.length + k }} />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/85">
        <span className="flex items-center gap-2"><i className="inline-block h-3 w-2 rounded-sm bg-white/50" /> Checked</span>
        <span className="flex items-center gap-2"><i className="inline-block h-3 w-2 rounded-sm bg-coral" /> Harvest</span>
        <span className="flex items-center gap-2"><i className="inline-block h-3 w-2 rounded-sm shadow-[inset_0_0_0_1.5px_rgba(255,255,255,.6)]" /> Missed</span>
        <span className="flex items-center gap-2"><i className="inline-block size-1.5 rounded-full bg-white" /> Receipt on Solana</span>
        {empty > 0 ? <span className="flex items-center gap-2"><i className="inline-block h-3 w-2 rounded-sm shadow-[inset_0_0_0_1px_rgba(255,255,255,.5)]" /> Upcoming</span> : null}
      </div>
    </div>
  );
}
