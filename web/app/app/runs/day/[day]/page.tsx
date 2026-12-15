import { notFound } from "next/navigation";
import { RunsView } from "@/components/RunsView";

export const revalidate = 60;

/** /app/runs?day=2026-12-14 is served from these cached pages (see the rewrites in next.config.mjs). Each day is built on first visit. */
export const generateStaticParams = () => [];

export default async function RunsOnDay({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) notFound();
  return <RunsView day={day} />;
}
