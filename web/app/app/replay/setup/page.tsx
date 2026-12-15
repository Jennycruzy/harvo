import { ReplayView } from "@/components/ReplayView";

export const revalidate = 60;

/** /app/replay?run=setup is served from this cached page (see the rewrites in next.config.mjs). */
export default function ReplaySetup() {
  return <ReplayView setup />;
}
