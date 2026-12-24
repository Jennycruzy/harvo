import type { Metadata } from "next";
import { BUYBACK_WALLET } from "@agent/constants";
import { Logo } from "@/components/Logo";
import { Footer, LandingHeader } from "@/components/Shell";
import { ShowMore } from "@/components/ShowMore";
import { TokenAddress } from "@/components/TokenAddress";
import { solscanTx, utcDay } from "@/lib/format";
import { loadBurns } from "@/lib/server/burns";

export const revalidate = 300;
export const metadata: Metadata = { title: "$HARVO burns · Harvo", description: "Every $HARVO buyback and burn, with its transaction on Solana." };

const coins = (n: number) => Math.floor(n).toLocaleString("en-US");
/** Every $HARVO there was at launch. */
const STARTING_SUPPLY = 1_000_000_000;
/** Rounded down, so it never says more than was burned. */
const share = (n: number) => `${(Math.floor((n / STARTING_SUPPLY) * 10_000) / 100).toFixed(2)}%`;
const sol = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 3 })} SOL`;

export default async function Burns() {
  const data = await loadBurns().catch(() => null);
  const total = data?.burns.reduce((s, b) => s + b.coins, 0) ?? 0;
  return (
    <>
      <LandingHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-5 pb-10 pt-4 sm:px-10 sm:pt-8">
        <section className="field px-6 py-12 sm:px-12 sm:py-16" aria-labelledby="burned">
          <div className="absolute right-10 top-1/2 hidden -translate-y-1/2 lg:block xl:right-16"><Logo size={280} plain /></div>
          {data ? (
            <>
              <h1 id="burned">
                <span className="nowrap block text-[clamp(40px,11.5vw,136px)] font-black leading-[0.9] tracking-[-0.05em]" data-testid="burned-total">{coins(total)}</span>
                <span className="mt-4 block text-2xl font-extrabold sm:text-3xl">$HARVO burned by the team</span>
              </h1>
              <p className="mt-4 max-w-xl text-lg text-white/85"><b className="text-white" data-testid="burned-share">{share(total)} of the starting supply</b>, removed for good. {coins(data.supply)} $HARVO remain.</p>
            </>
          ) : (
            <><h1 id="burned" className="text-4xl font-black sm:text-6xl">$HARVO burns</h1><p className="mt-4 text-lg">Solana did not answer just now, so the burns cannot be shown. Reload in a minute.</p></>
          )}
        </section>
        <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-16">
          <section aria-labelledby="list">
            <h2 id="list" className="text-3xl font-black tracking-tight">Every burn</h2>
            <div className="mt-5 space-y-3">
              <ShowMore first={10} step={20} items={(data?.burns ?? []).map((b) => (
                  <a key={b.signature} href={solscanTx(b.signature)} target="_blank" rel="noreferrer" className="card-line flex flex-col gap-1 text-ink no-underline sm:flex-row sm:items-center sm:justify-between sm:gap-6" data-testid="burn">
                    <span className="nowrap text-2xl font-black tracking-tight">{coins(b.coins)}</span>
                    <span className="text-sm text-muted sm:text-right"><span className="nowrap block font-bold text-ink">{b.sol !== null ? `Buyback and burn, ${sol(b.sol)}` : "Team burn"} ↗</span>{b.at ? <span className="nowrap block">{utcDay(b.at)}</span> : null}</span>
                  </a>
                ))} />
            </div>
          </section>
          <section aria-labelledby="how">
            <h2 id="how" className="text-3xl font-black tracking-tight">How it works</h2>
            <p className="mt-4 text-muted">The bot checks every hour. When it buys $HARVO, it burns it in the same transaction.{data?.split ? " Half of the creator fees pay for it." : ""}</p>
            {data?.state ? <p className="mt-3 text-muted" data-testid="buyback-look">Last check: {utcDay(data.state.checkedAt)}.</p> : null}
            {BUYBACK_WALLET ? <p className="mt-3 text-muted"><a href={`https://solscan.io/account/${BUYBACK_WALLET}`} target="_blank" rel="noreferrer">See the wallet ↗</a></p> : null}
            <TokenAddress />
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
