import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/Shell";
import { TokenAddress } from "@/components/TokenAddress";

export const metadata: Metadata = { title: "About · Harvo", description: "What Harvo does, who builds it, and the facts about the $HARVO coin." };

const facts = [["Network", "Solana"], ["Launched", "23 December 2026"], ["Starting supply", "1,000,000,000"], ["Decimals", "6"]];

export default function About() {
  return (
    <Page title="About Harvo" lead="Harvo helps Solana holders book their losses for tax and keep their coins.">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="space-y-10">
          <section aria-labelledby="what">
            <h2 id="what" className="text-3xl font-black tracking-tight">What it does</h2>
            <p className="mt-4 text-muted">Harvo checks your coins every 30 minutes. When one is worth less than you paid, it sells it and buys it back in one transaction. You choose the coins and the limit, and you can stop it at any time.</p>
          </section>
          <section aria-labelledby="who">
            <h2 id="who" className="text-3xl font-black tracking-tight">Who builds it</h2>
            <p className="mt-4 text-muted">Harvo is built by <a href="https://github.com/Jennycruzy" target="_blank" rel="noreferrer">Jennycruzy</a>, an independent builder. It won 1st place in the Long Tail hackathon by Superteam and CoinGecko in December 2026.</p>
          </section>
          <section aria-labelledby="find">
            <h2 id="find" className="text-3xl font-black tracking-tight">Find us</h2>
            <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2"><a href="https://x.com/use_harvo" target="_blank" rel="noreferrer">X, @use_harvo ↗</a><a href="https://github.com/Jennycruzy/harvo" target="_blank" rel="noreferrer">The code ↗</a><Link href="/app/runs">Every run</Link></p>
          </section>
        </div>
        <section aria-labelledby="coin" className="card self-start sm:p-8">
          <h2 id="coin" className="text-3xl font-black tracking-tight">$HARVO</h2>
          <p className="mt-3 text-muted">The official coin of Harvo.</p>
          <dl className="mt-5 divide-y divide-line border-y border-line">
            {facts.map(([k, v]) => <div key={k} className="flex justify-between gap-6 py-3"><dt className="text-muted">{k}</dt><dd className="num font-bold">{v}</dd></div>)}
          </dl>
          <TokenAddress />
          <p className="mt-5"><Link href="/burns">See every burn</Link></p>
        </section>
      </div>
    </Page>
  );
}
