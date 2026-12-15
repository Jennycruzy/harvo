import { answerQuestion } from "@agent/ask";
import { parseModels } from "@agent/note";
import { loadRun } from "@/lib/server/data";
import { env } from "@/lib/server/env";
import { fail, json, limited } from "@/lib/server/http";

/** Answers a question using only the stored run file. */
export async function POST(req: Request) {
  const blocked = limited(req, "ask", 10);
  if (blocked) return blocked;
  try {
    const { n, q } = (await req.json()) as { n: number; q: string };
    if (typeof q !== "string" || !q.trim() || q.length > 200) return json({ error: "Ask a short question about this run." }, 400);
    const run = await loadRun(Number(n));
    if (!run) return json({ error: "No such run." }, 404);
    const key = env("OPENROUTER_API_KEY");
    const model = env("NOTE_MODEL") ? parseModels(env("NOTE_MODEL"))[0] : undefined;
    const a = await answerQuestion(run, q, key && model ? { apiKey: key, model, timeoutMs: 12_000 } : undefined);
    return json({ answer: a.text, field: a.field, topic: a.topic, source: a.source === "model" ? "A free language model phrased this from the run file and every number was checked against it." : "Taken straight from the run file." });
  } catch (e) {
    return fail(e);
  }
}
