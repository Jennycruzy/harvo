import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cardPath, cardPost } from "@agent/card";
import { HarvestTicket } from "@/components/HarvestTicket";
import { ShareCard } from "@/components/ShareCard";
import { Footer, LandingHeader } from "@/components/Shell";
import { SITE } from "@/lib/site";
import { solscanTx } from "@/lib/format";
import { loadCard } from "@/lib/server/card";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await loadCard((await params).id).catch(() => null);
  if (!c) return {};
  const title = `${c.line} ${c.loss} booked on $${c.symbol}`;
  const description = "Harvo sold the coin at a loss and bought it straight back in one Solana transaction.";
  const images = [{ url: `${SITE}${cardPath(c.id)}/card.png`, width: 1200, height: 630, alt: `A torn ticket: ${c.loss} loss booked on $${c.symbol}, ${c.kept} ${c.symbol} still in the wallet.` }];
  return { title: `${title} · Harvo`, description, openGraph: { title, description, url: `${SITE}${cardPath(c.id)}`, siteName: "Harvo", images }, twitter: { card: "summary_large_image", title, description, images } };
}

export default async function CardPage({ params }: Props) {
  const c = await loadCard((await params).id);
  if (!c) notFound();
  return (
    <>
      <LandingHeader />
      <main id="main" className="mx-auto max-w-[960px] px-5 pb-10 pt-4 sm:px-10 sm:pt-8">
        <h1 className="sr-only">{c.line} {c.loss} loss booked on {c.symbol}, coin kept.</h1>
        <div className="ticket" role="img" aria-label={`A torn ticket. The stub says ${c.loss} loss booked on ${c.symbol}. The part that stays says ${c.kept} ${c.symbol} still in the wallet.`} data-testid="harvest-ticket">
          <div aria-hidden="true"><HarvestTicket card={c} u={(n) => `${(n / 12).toFixed(4)}cqw`} stub="ticket-stub" /></div>
        </div>
        <ShareCard url={`${SITE}${cardPath(c.id)}`} image={`${cardPath(c.id)}/card.png`} text={cardPost(c)} name={`harvo-${c.symbol.replace(/[^\w-]/g, "") || "harvest"}-run-${c.id}.png`} />
        <div className="mt-10 grid gap-8 sm:grid-cols-2">
          <section>
            <h2 className="text-2xl font-black tracking-tight">It really happened</h2>
            <p className="mt-2 text-muted">{c.symbol}{c.down ? ` was ${c.down} below what the wallet paid` : " was below what the wallet paid"}. The agent sold it and bought it back in one transaction{c.cost ? `, for a round trip cost of ${c.cost}` : ""}.{c.demo ? " This one is Harvo's own demo wallet." : ""}</p>
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 font-semibold"><a href={solscanTx(c.tx)} target="_blank" rel="noreferrer">See it on Solscan ↗</a><Link href={`/app/runs/${c.run}`}>See the numbers</Link></p>
          </section>
          <section>
            <h2 className="text-2xl font-black tracking-tight">Got a coin that fell too?</h2>
            <p className="mt-2 text-muted">Look at any wallet for coins below cost. Read only, nothing to sign.</p>
            <p className="mt-4"><Link className="btn btn-quiet" href="/app">Check a wallet</Link></p>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
