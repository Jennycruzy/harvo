import { notFound } from "next/navigation";
import { RunsView, RUN_FILTERS } from "@/components/RunsView";

export const revalidate = 60;
export const dynamicParams = false;

/** /app/runs?f=harvested and the others are served from these cached pages (see the rewrites in next.config.mjs). */
export const generateStaticParams = () => RUN_FILTERS.map((f) => ({ f }));

export default async function RunsFiltered({ params }: { params: Promise<{ f: string }> }) {
  const { f } = await params;
  if (!(RUN_FILTERS as readonly string[]).includes(f)) notFound();
  return <RunsView f={f} />;
}
