import { loadAllRuns } from "@/lib/server/data";
import { fail } from "@/lib/server/http";

const csv = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;

/** Realised losses the agent booked for one wallet, from the run files. Not a tax form. */
export async function GET(req: Request) {
  try {
    const owner = new URL(req.url).searchParams.get("owner") ?? "";
    const rows = [["date", "coin", "mint", "units", "proceeds_usd", "average_cost_usd", "loss_usd", "transaction"]];
    for (const run of await loadAllRuns(1000))
      for (const o of run.owners)
        if (!owner || o.owner === owner)
          for (const c of o.coins)
            if (c.code === "HARVESTED" && c.tx)
              rows.push([run.slot, c.symbol, c.mint, c.numbers.units, c.numbers.valueUsd, c.numbers.avgCostUsd, c.numbers.lossUsd, c.tx.signature].map(csv) as string[]);
    const body = rows.map((r) => r.join(",")).join("\n") + "\n";
    return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="harvo-realised-losses.csv"' } });
  } catch (e) {
    return fail(e);
  }
}
