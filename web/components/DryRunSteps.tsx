import { rangeText } from "@agent/dip";
import { noSimilarText } from "@agent/similartext";
import type { CgRef } from "@agent/types";
import type { DryRunSteps as Steps } from "@agent/dryrun";
import { pct2, short, usd, utcStamp } from "@/lib/format";

function Sources({ refs }: { refs: CgRef[] }) {
  if (!refs.length) return null;
  const seen = new Set<string>();
  const list = refs.filter((r) => (seen.has(r.endpoint + r.sha256) ? false : (seen.add(r.endpoint + r.sha256), true)));
  return (
    <details className="mt-2 text-sm text-muted">
      <summary className="cursor-pointer">Where these numbers came from</summary>
      <ul className="mt-1 space-y-1">
        {list.map((r) => <li key={r.endpoint + r.sha256} className="num break-all">{r.endpoint} · sha256 {short(r.sha256)}</li>)}
      </ul>
    </details>
  );
}

const nice = (id: string) => id.replaceAll("-", " ");

/** Two read-only steps for the coin the dry run picked: the similar coin and the recent dip. Data by CoinGecko. */
export function DryRunSteps({ steps, symbol }: { steps: Steps; symbol: string }) {
  const { similar, dip } = steps;
  const w = dip?.window;
  return (
    <div className="space-y-4">
      <section className="card-line">
        <h3 className="text-xl font-bold">Step: the dip, from live candles</h3>
        {w && w.hours > 0 ? (
          <>
            {w.drop ? (
              <p className="mt-1">In the last 24 hours {symbol} fell <strong>{pct2(w.drop.pct)}</strong>, from {usd(w.drop.highUsd, 6)} at {utcStamp(w.drop.highAt)} to {usd(w.drop.lowUsd, 6)} at {utcStamp(w.drop.lowAt)}. That is {w.drop.minutes >= 120 ? `${Math.round(w.drop.minutes / 60)} hours` : `${w.drop.minutes} minutes`} from top to bottom.</p>
            ) : <p className="mt-1">{symbol} made no lower low after a high in the last 24 hours.</p>}
            {w.medianDailyRangePct != null ? <p className="mt-1 text-muted">{rangeText(w.medianDailyRangePct, w.days)}, so a dip can open and close between two daily checks.</p> : null}
          </>
        ) : <p className="mt-1 text-muted">{dip?.error ?? "No candles were available."}</p>}
        <Sources refs={dip?.refs ?? []} />
      </section>
      <section className="card-line">
        <h3 className="text-xl font-bold">Step: a similar coin</h3>
        {similar?.pick ? (
          <p className="mt-1">If this wallet were set up for a similar-coin buy back, the pick for {symbol} would be <strong>{similar.pick.symbol}</strong>: {similar.pick.matched ? <>it shares the CoinGecko category <strong>{similar.pick.matched}</strong> with {symbol}</> : <>category {nice(similar.pick.category)}</>}, CoinGecko safety score {similar.pick.gtScore != null ? Math.round(similar.pick.gtScore) : "not given"} out of 100, pool depth {usd(similar.pick.reserveUsd, 0)}. This dry run still sells and buys back {symbol} itself.</p>
        ) : similar?.error ? <p className="mt-1 text-muted">{similar.error}</p> : (
          <div className="mt-1 text-muted">
            <p>{noSimilarText(symbol, similar?.categories, similar?.rejected, similar?.own).line}</p>
            {noSimilarText(symbol, similar?.categories, similar?.rejected, similar?.own).items.length ? (
              <ul className="mt-1 list-disc pl-6" data-similar-rejected>
                {noSimilarText(symbol, similar?.categories, similar?.rejected, similar?.own).items.map((t) => <li key={t}>{t}</li>)}
              </ul>
            ) : null}
          </div>
        )}
        <Sources refs={similar?.refs ?? []} />
      </section>
    </div>
  );
}
