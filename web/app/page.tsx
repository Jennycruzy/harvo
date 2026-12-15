import Link from "next/link";
import { Footer, LandingHeader } from "@/components/Shell";
import { Chip } from "@/components/Chip";
import { DayStrip } from "@/components/DayStrip";
import { HeroForm } from "@/components/HeroForm";
import { WHY_EVERY_30 } from "@agent/cadence";
import { WatchedLine } from "@/components/WatchedLine";
import { OwnWork } from "@/components/OwnWork";
import { RoundTrip } from "@/components/RoundTrip";
import { HeroTabs } from "@/components/HeroTabs";
import { RealHarvest, realCoin } from "@/components/RealHarvest";
import { PackModes } from "@/components/PackModes";
import { RunCard } from "@/components/RunCard";
import { SAMPLE_WALLETS } from "@/lib/samples";
import { loadSnapshot } from "@/lib/server/data";
import { landingRange } from "@/lib/server/range";
import { holderHarvestRun } from "@/lib/server/holder";
import { statesFor } from "@/lib/server/landing";
import { receiptsFor } from "@/lib/server/receipts";
import { counters, testNote } from "@agent/receipts";
import { latestLandedHarvest } from "@agent/landed";
import type { IndexEntry, RunFile } from "@agent/record";
import type { HarvestState } from "@agent/landed";

export const dynamic = "force-dynamic";

async function latest() {
  try {
    // Every counter comes from this one snapshot of the index and the run files read with it.
    const snap = await loadSnapshot();
    const lastHarvestN = [...snap.index].reverse().find((r) => r.harvested > 0)?.n;
    const lastHarvest = snap.runs.find((r) => r.n === lastHarvestN);
    const lastRun = snap.runs.at(-1);
    // "The real harvest" is the newest landed one on a real holder's wallet; the demo wallet's harvests are not it.
    const [holderRun, receipts] = await Promise.all([holderHarvestRun(), receiptsFor(snap.runs).catch(() => new Map())]);
    const harvest = holderRun ?? lastHarvest ?? null;
    const check = lastRun ?? null;
    const c = counters(snap.index, snap.runs, receipts);
    return {
      states: await statesFor([harvest, check].filter((r): r is NonNullable<typeof r> => r !== null)).catch(() => ({} as Record<string, HarvestState>)),
      runs: snap.index,
      runCount: c.runs,
      harvests: c.harvests,
      tests: c.tests,
      realRun: holderRun?.n ?? latestLandedHarvest(snap.index)?.n ?? null,
      holderRun,
      receipts: c.anchored,
      harvest,
      check,
    };
  } catch {
    return { realRun: null as number | null, states: {} as Record<string, HarvestState>, runs: [] as IndexEntry[], runCount: 0, holderRun: null as RunFile | null, harvests: 0, tests: 0, receipts: 0, harvest: null, check: null };
  }
}

const steps = (range: string | null) => [
  ["Connect and choose", "Connect your wallet. Harvo reads your coins and your average cost from CoinGecko and lists the ones below cost."],
  ["Sign once", "You sign one capped permission, your harvest budget. It lets the agent move up to that amount of each chosen coin, and nothing more."],
  ["The agent checks every 30 minutes", `When a coin is down past your threshold and CoinGecko's checks pass, it sells and buys back in one Solana transaction. The agent pays the fees. Why every 30 minutes? A dip can open and close inside one day, so a once-a-day check would miss it. ${WHY_EVERY_30}${range ? ` ${range}` : ""}`],
  ["Every run is public", "Each run, including the ones where nothing happened, is published with the CoinGecko numbers behind it and a chained receipt on chain. Revoke in one tap."],
];

const sources = [
  ["CoinGecko", "Average cost from wallet profit and loss, holdings from wallet balances, prices to check every swap quote, token safety fields, pool depth to size each trade, and categories to find similar coins. Every number on a run shows the endpoint it came from, the values used and a fingerprint (sha256) of the full response."],
  ["Solana", "A capped token permission you sign, one atomic Jupiter transaction for sell and buy back, memo receipts that chain every run, and Blinks to grant, top up or revoke from a link."],
];

export default async function Landing() {
  const [{ runs, runCount, holderRun, harvest, check, harvests, tests, receipts, states, realRun }, range] = await Promise.all([latest(), landingRange().catch(() => null)]);
  return (
    <>
      <LandingHeader />
      <main id="main">
        <section className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 pb-16 pt-6 sm:px-10 lg:min-h-[calc(100svh-76px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:pb-10">
          <div className="fade-in">
            <h1 className="text-[clamp(44px,5.4vw,80px)] font-black leading-[0.95] tracking-[-0.045em]">
              Book the loss.{" "}<br /><span className="text-cobalt">Keep&nbsp;the&nbsp;coin.</span>
            </h1>
            <p className="mt-6 max-w-[30em] text-[19px] leading-relaxed text-[#2a3160]">
              Harvo is an AI agent on Solana. Every 30 minutes it checks what you paid for each coin against today&apos;s price on CoinGecko. When one is down, it sells and buys it back in one transaction, so the loss counts for tax and the coin stays in your wallet.
            </p>
            <OwnWork />
            <HeroForm />
            <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
              <span>Read only. No signing to look.</span>
              <span>Prices and your cost from <b className="text-ink">CoinGecko</b></span>
              <Link href="/app/setup">Set up the agent</Link>
            </p>
          </div>
          {holderRun && realCoin(holderRun, states) ? (
            <HeroTabs
              realLabel={`Real (run ${holderRun.n})`}
              simulatedLabel="Same rules on a bigger wallet (simulated)"
              real={<RealHarvest run={holderRun} states={states} />}
              simulated={<RoundTrip realRun={realRun} />}
            />
          ) : (
            <RoundTrip realRun={realRun} />
          )}
        </section>

        <section aria-labelledby="record" className="field mx-3 sm:mx-6">
          <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-10 sm:py-20">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
              <div>
                <h2 id="record" className="max-w-2xl text-4xl font-black leading-[1.02] tracking-[-0.035em] sm:text-5xl">It checks every 30 minutes, and every check is on the record.</h2>
                <p className="mt-4 max-w-xl text-lg text-white/85">One bar per check over the last day, read live from the public record. Click any bar to see the CoinGecko numbers behind it.</p>
              </div>
              <dl className="num grid grid-cols-3 gap-6 sm:gap-10">
                {[["Checks", runCount], [harvests === 1 ? "Harvest" : "Harvests", harvests], ["Receipts", receipts]].map(([k, v]) => (
                  <div key={String(k)}>
                    <dt className="text-sm text-white/80">{k}</dt>
                    <dd className="text-4xl font-black tracking-tight sm:text-5xl">{v}</dd>
                    {k === "Receipts" ? <p className="mt-1 text-xs text-white/80">of {runCount} runs</p> : null}
                    {/^Harvests?$/.test(String(k)) && testNote(tests) ? <p className="mt-1 text-xs text-white/80">{testNote(tests)}</p> : null}
                  </div>
                ))}
              </dl>
            </div>
            <div className="mt-12"><DayStrip runs={runs} /></div>
            <p className="mt-8"><Link href="/app/runs" className="btn btn-light">See every run</Link></p>
          </div>
        </section>

        <section aria-labelledby="how" className="mx-auto grid max-w-[1240px] gap-10 px-5 py-20 sm:px-10 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)] lg:py-28">
          <div>
            <h2 id="how" className="text-4xl font-black leading-[1.02] tracking-[-0.035em] sm:text-5xl lg:sticky lg:top-10">How it works</h2>
          </div>
          <ol className="space-y-px overflow-hidden rounded-3xl bg-line shadow-[var(--shadow)]">
            {steps(range).map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-4 bg-white p-6 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:p-8">
                <span className="num text-4xl font-black leading-none text-cobalt sm:text-5xl" aria-hidden="true">{i + 1}</span>
                <div>
                  <h3 className="text-xl font-extrabold sm:text-2xl">{t}</h3>
                  <p className="mt-2 text-muted">{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="try" className="mx-auto max-w-[1240px] px-5 sm:px-10">
          <div className="card grid gap-6 sm:p-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div>
              <h2 id="try" className="text-3xl font-black tracking-[-0.03em]">Try it now, with no wallet and no money</h2>
              <p className="mt-2 max-w-2xl text-muted">The app simulates a real harvest on mainnet for a public sample wallet and shows every check. Simulated, nothing sent.</p>
              <WatchedLine className="mt-3 max-w-2xl font-semibold" />
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href={`/app/dry-run?wallet=${SAMPLE_WALLETS[0]!.address}`} className="btn">Simulate on a sample wallet</Link>
              <Link href="/app" className="btn btn-quiet">Open the app</Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="latest" className="mx-auto max-w-[1240px] px-5 pt-20 sm:px-10">
          <h2 id="latest" className="text-3xl font-black tracking-[-0.03em] sm:text-4xl">Latest harvest</h2>
          <div className="mt-6">
            {harvest ? <RunCard run={harvest} states={states} harvestOnly /> : <div className="card"><p>No harvest has been recorded yet.</p></div>}
            {check ? (
              <p className="mt-4 flex flex-wrap items-center gap-2">
                <strong>Latest check:</strong>
                <span className="num">run {check.n}, {check.slot.slice(11, 16)} UTC</span>
                {check.alerts?.includes("MISSED") ? <Chip code="MISSED" /> : check.owners.flatMap((o) => o.coins).map((c) => <span key={c.mint} className="inline-flex items-center gap-1"><span className="text-sm">{c.symbol}</span><Chip code={c.code} state={c.tx ? states[c.tx.signature] : null} /></span>)}
              </p>
            ) : null}
          </div>
        </section>

        <section aria-labelledby="sources" className="mx-auto max-w-[1240px] px-5 pt-20 sm:px-10">
          <h2 id="sources" className="text-3xl font-black tracking-[-0.03em] sm:text-4xl">Where every number comes from</h2>
          <dl className="mt-6 divide-y divide-line border-y border-line">
            {sources.map(([k, v]) => (
              <div key={k} className="grid gap-2 py-6 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-8">
                <dt className="text-2xl font-black tracking-tight text-cobalt">{k}</dt>
                <dd className="max-w-3xl text-[17px] text-[#2a3160]">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="limits" aria-labelledby="lim" className="mx-auto max-w-[1240px] px-5 pt-20 sm:px-10">
          <div className="card sm:p-10">
            <h2 id="lim" className="text-3xl font-black tracking-[-0.03em]">Limits and safety</h2>
            <div className="mt-5"><PackModes /></div>
            <ul className="mt-5 grid gap-x-10 gap-y-4 text-muted md:grid-cols-2">
              <li>{WHY_EVERY_30.replace("Prices move", "Why every 30 minutes: prices move")}</li>
              <li>You give the agent a capped permission on chosen coins. It can move at most that cap, and only through a one-step sell and buy back that it simulates and checks before sending.</li>
              <li>If the agent&apos;s key were stolen, up to the cap could be moved. That is why the cap is small and you can revoke in one tap.</li>
              <li>A token account holds one permission. If another app asks for one on the same coin, ours is replaced and the agent stops for that coin.</li>
              <li>In the US the wash-sale rule does not cover crypto today, so buying the same coin back is not blocked by it. A tax adviser may still ask whether a trade had a purpose besides the tax, and a proposed US bill would bring crypto under the rule. In the UK, Canada and Australia same-coin buy back does not book the loss, so choose the 31-day pack there. Not tax advice.</li>
              <li>The limit is enforced by the capped permission, the checks on every simulation before sending, and the public record. There is no separate on-chain guard program.</li>
            </ul>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
