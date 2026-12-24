import { MAX_COST_PCT } from "@agent/limits";
import { cgClient, rpc } from "@/lib/server/clients";
import { dryRun, reasonOptions } from "@/lib/server/dryrun";
import { json, limited } from "@/lib/server/http";
import { BadAddress } from "@/lib/server/portfolio";
import { resetsFor } from "@/lib/server/resets";

export const maxDuration = 60;

/**
 * The same read-only dry run as /api/dry-run, sent as lines of JSON while it works:
 * {"step": "..."} for each step as it starts, then {"result": ...} or {"error": "..."}.
 */
export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  const blocked = limited(req, "dryrun", 10);
  if (blocked) return blocked;
  if (!wallet.trim()) return json({ error: "Paste a wallet address." }, 400);
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        send({ step: "Starting a read-only simulation. Nothing will be sent." });
        const result = await dryRun(rpc(), cgClient(), wallet, undefined, reasonOptions(), await resetsFor(wallet.trim()), (step) => send({ step }), MAX_COST_PCT);
        send({ result });
      } catch (e) {
        console.error("dry run stream error:", (e as Error).message?.replace(/api-key=[^&\s]+/g, "api-key=…"));
        send({ error: e instanceof BadAddress ? e.message : "Something went wrong reading the network. Try again in a moment." });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
