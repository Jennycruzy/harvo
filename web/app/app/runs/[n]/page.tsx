import Link from "next/link";
import { notFound } from "next/navigation";
import { Page } from "@/components/Shell";
import { RunStory } from "@/components/RunStory";
import { Attribution } from "@/components/Attribution";
import { loadRun } from "@/lib/server/data";

export const dynamic = "force-dynamic";

export default async function RunDetail({ params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const run = Number.isInteger(Number(n)) ? await loadRun(Number(n)) : null;
  if (!run) notFound();
  return (
    <Page title={`Run ${run.n}`} lead="Every number links to the stored CoinGecko response it came from.">
      <RunStory run={run} />
      <p className="mt-6"><Link href="/app/runs">All runs</Link></p>
      <div className="mt-6"><Attribution /></div>
    </Page>
  );
}
