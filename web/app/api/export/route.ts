import { EXPORT_HEADER, exportRows } from "@agent/export";
import { loadAllRuns } from "@/lib/server/data";
import { decimalsFor } from "@/lib/server/decimals";
import { fail } from "@/lib/server/http";
import { landedPendingSigs } from "@/lib/server/resets";
import { loadHarvestRuns } from "@/lib/server/data";

const csv = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;

/** Realised losses the agent booked for one wallet, from the run files. Not a tax form. */
export async function GET(req: Request) {
  try {
    const owner = new URL(req.url).searchParams.get("owner") ?? "";
    const runs = await loadAllRuns(1000);
    const decimals: Record<string, number> = {};
    for (const run of runs.filter((r) => r.owners.some((o) => o.coins.some((c) => c.code === "HARVESTED")))) Object.assign(decimals, await decimalsFor(run));
    const rows = [EXPORT_HEADER, ...exportRows(runs, owner, decimals, await landedPendingSigs(await loadHarvestRuns()))];
    const body = rows.map((r) => r.map(csv).join(",")).join("\n") + "\n";
    return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="harvo-realised-losses.csv"' } });
  } catch (e) {
    return fail(e);
  }
}
