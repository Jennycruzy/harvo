import Link from "next/link";
import { watchedLine } from "@agent/watch";
import { latestWatched } from "@/lib/server/watched";
import { utcStamp } from "@/lib/format";

/** What the same checks would book on the three public sample wallets, from the latest timer run. Simulated: kept apart from every real count. */
export async function WatchedLine({ className = "" }: { className?: string }) {
  const w = await latestWatched();
  if (!w) return null;
  return (
    <p className={className} data-testid="watched-line">
      {watchedLine(w.watched)}.{" "}
      <span className="text-sm text-muted">
        Read in <Link href={`/app/runs/${w.run}`}>run {w.run}</Link>, {utcStamp(w.watched.at)}. Dry run of{" "}
        {w.watched.wallets.map((x, i) => (
          <span key={x.address}>{i ? ", " : ""}<Link href={`/app/dry-run?wallet=${x.address}`}>{x.label.toLowerCase()}</Link></span>
        ))}
        .
      </span>
    </p>
  );
}
