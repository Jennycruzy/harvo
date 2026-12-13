import Link from "next/link";
import { Footer, Header } from "@/components/Shell";
import { Chip } from "@/components/Chip";
import { RunCard } from "@/components/RunCard";
import { TryCard } from "@/components/TryCard";
import { SAMPLE_WALLETS } from "@/lib/samples";
import { loadIndex, loadRun } from "@/lib/server/data";

export const dynamic = "force-dynamic";

async function latest() {
  try {
    const idx = await loadIndex();
    const lastHarvest = [...idx.runs].reverse().find((r) => r.harvested > 0);
    const lastRun = idx.runs.at(-1);
    return {
      count: idx.runs.length,
      harvests: idx.runs.reduce((s, r) => s + r.harvested, 0),
      harvest: lastHarvest ? await loadRun(lastHarvest.n) : null,
      check: lastRun ? await loadRun(lastRun.n) : null,
    };
  } catch {
    return { count: 0, harvests: 0, harvest: null, check: null };
  }
}

const steps = [
  ["Connect and choose", "Connect your wallet. Harvo reads your coins and your average cost from CoinGecko and lists the ones below cost."],
  ["Sign once", "You sign one capped permission, your harvest budget. It lets the agent move up to that amount of each chosen coin, and nothing more."],
  ["The agent checks every 30 minutes", "When a coin is down past your threshold and CoinGecko's checks pass, it sells and buys back in one Solana transaction. The agent pays the fees. Why every 30 minutes? A dip can open and close inside one day, so a once-a-day check would miss it. Over the last 30 days the median gap between a day's high and low was 7.2% for WIF, 6.4% for BONK and 7.4% for POPCAT (CoinGecko daily candles, read 13 Dec 2026)."],
  ["Every run is public", "Each run, including the ones where nothing happened, is published with the CoinGecko numbers behind it and a chained receipt on chain. Revoke in one tap."],
];

export default async function Landing() {
  const { count, harvest, check, harvests } = await latest();
  return (
    <>
      <Header />
      <main id="main" className="mx-auto max-w-5xl px-4">
        <section className="py-12 sm:py-20">
          <h1 className="max-w-3xl text-4xl font-extrabold leading-tight tracking-tight text-green-ink sm:text-6xl">
            Harvo is an AI agent that books your crypto losses for tax while you sleep, and you keep every coin.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-muted">
            Tax-loss harvesting means selling a coin that is worth less than you paid, so the loss counts on your tax return, then buying it back so you still own it. Harvo does it for you.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/app/dry-run" className="btn">Try it on any wallet</Link>
            <Link href="/app/runs" className="btn btn-quiet">See every run</Link>
            <Link href="/app/setup" className="btn btn-quiet">Set it up</Link>
          </div>
        </section>

        <div className="pb-12"><TryCard wallet={SAMPLE_WALLETS[0]!.address} /></div>

        <section aria-labelledby="latest" className="pb-12">
          <h2 id="latest" className="text-2xl font-bold">Latest harvest</h2>
          <div className="mt-4">
            {harvest ? <RunCard run={harvest} /> : <div className="card"><p>No harvest has been recorded yet.</p></div>}
            {check ? (
              <p className="mt-4 flex flex-wrap items-center gap-2">
                <strong>Latest check:</strong>
                <span className="num">run {check.n}, {check.slot.slice(11, 16)} UTC</span>
                {check.alerts?.includes("MISSED") ? <Chip code="MISSED" /> : check.owners.flatMap((o) => o.coins).map((c) => <span key={c.mint} className="inline-flex items-center gap-1"><span className="text-sm">{c.symbol}</span><Chip code={c.code} /></span>)}
              </p>
            ) : null}
            <p className="mt-2 text-sm text-muted num">{count} {count === 1 ? "run" : "runs"} published, {harvests} {harvests === 1 ? "harvest" : "harvests"}, all read live from the public record.</p>
          </div>
        </section>

        <section aria-labelledby="how" className="pb-12">
          <h2 id="how" className="text-2xl font-bold">How it works</h2>
          <ol className="mt-4 grid gap-4 sm:grid-cols-2">
            {steps.map(([t, d], i) => (
              <li key={t} className="card">
                <p className="num text-sm font-bold text-green-ink">Step {i + 1}</p>
                <h3 className="mt-1 text-xl font-bold">{t}</h3>
                <p className="mt-2 text-muted">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid gap-4 pb-12 sm:grid-cols-2">
          <div className="card-line">
            <h2 className="text-xl font-bold">What CoinGecko does here</h2>
            <p className="mt-2 text-muted">Average cost from wallet profit and loss, holdings from wallet balances, prices to check every swap quote, token safety fields, pool depth to size each trade, and categories to find similar coins. Every number on a run shows the endpoint it came from, the values used and a fingerprint (sha256) of the full response.</p>
          </div>
          <div className="card-line">
            <h2 className="text-xl font-bold">What Solana does here</h2>
            <p className="mt-2 text-muted">A capped token permission you sign, one atomic Jupiter transaction for sell and buy back, memo receipts that chain every run, and Blinks to grant, top up or revoke from a link.</p>
          </div>
        </section>

        <section id="limits" aria-labelledby="lim" className="card pb-6">
          <h2 id="lim" className="text-xl font-bold">Limits and safety</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-muted">
            <li>You give the agent a capped permission on chosen coins. It can move at most that cap, and only through a one-step sell and buy back that it simulates and checks before sending.</li>
            <li>If the agent&apos;s key were stolen, up to the cap could be moved. That is why the cap is small and you can revoke in one tap.</li>
            <li>A token account holds one permission. If another app asks for one on the same coin, ours is replaced and the agent stops for that coin.</li>
            <li>Same-coin buy back books the loss under current US rules. A proposed US bill would change that. In the UK, Canada and Australia it does not, so choose the 31-day pack there. Not tax advice.</li>
            <li>The limit is enforced by the capped permission, the checks on every simulation before sending, and the public record. There is no separate on-chain guard program.</li>
          </ul>
        </section>
      </main>
      <Footer />
    </>
  );
}
