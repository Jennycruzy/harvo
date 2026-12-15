import { loadIndex } from "@/lib/server/data";
import { json } from "@/lib/server/http";

const PAGES = ["/", "/app", "/app/runs", "/app/replay"];

/**
 * Asks for the cached pages so each is refreshed in the background before a visitor needs it. The agent server calls this every 10 minutes; Vercel calls it once a day as a backup.
 * It reads only public pages of this site and returns how long each took.
 */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const last = (await loadIndex().catch(() => ({ runs: [] }))).runs.at(-1);
  const paths = last ? [...PAGES, `/app/runs/${last.n}`] : PAGES;
  const out = await Promise.all(
    paths.map(async (p) => {
      const t0 = Date.now();
      const ok = await fetch(origin + p).then((r) => r.ok).catch(() => false);
      return { path: p, ok, ms: Date.now() - t0 };
    }),
  );
  return json({ warmed: out });
}
