import Link from "next/link";
import { notFound } from "next/navigation";
import { Page } from "@/components/Shell";
import { RunStory } from "@/components/RunStory";
import { AskWhy } from "@/components/AskWhy";
import { Attribution } from "@/components/Attribution";
import { tidyNote } from "@agent/notetext";
import { isOlderNote, OLDER_NOTE_LABEL } from "@agent/note";
import { runKind } from "@agent/runkind";
import { loadRunWithRepairs, loadRun } from "@/lib/server/data";
import { receiptsFor } from "@/lib/server/receipts";
import { decimalsFor } from "@/lib/server/decimals";
import { statesFor } from "@/lib/server/landing";

export const revalidate = 60;

/** No run is built ahead; each is built the first time it is asked for, then served from the cache and refreshed in the background. */
export const generateStaticParams = () => [];

export default async function RunDetail({ params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const run = Number.isInteger(Number(n)) ? await loadRun(Number(n)) : null;
  if (!run) notFound();
  return (
    <Page title={`Run ${run.n}`} lead={`${runKind(run.n, run.trigger).label}. Each number comes from a CoinGecko response. Below are the endpoint, the values used and a fingerprint of the full response.`}>
      {run.note ? <section className="card mb-6"><h2 className="text-lg font-bold">Daily note</h2><p className="mt-1">{run.note.source === "template" ? tidyNote(run.note.text) : run.note.text}</p><p className="mt-1 text-sm text-muted">{run.note.source === "model" ? "Written by a free language model from numbered facts; every number was checked." : "Written from a template. Plain code decides every trade."}</p>{isOlderNote(run.note) ? <p className="mt-1 text-xs text-muted" data-older-note>{OLDER_NOTE_LABEL}</p> : null}</section> : null}
      <RunStory run={run} decimals={await decimalsFor(run)} states={await statesFor([run])} receipt={(await receiptsFor(await loadRunWithRepairs(run).catch(() => [run]))).get(run.n)} />
      <AskWhy n={run.n} />
      <p className="mt-6"><Link href="/app/runs">All runs</Link></p>
      <div className="mt-6"><Attribution /></div>
    </Page>
  );
}
