import { fail, json } from "@/lib/server/http";
import { loadIndex, loadRun } from "@/lib/server/data";

export async function GET(req: Request) {
  try {
    const n = new URL(req.url).searchParams.get("n");
    if (n) {
      const run = await loadRun(Number(n));
      return run ? json(run) : json({ error: "No such run." }, 404);
    }
    return json(await loadIndex());
  } catch (e) {
    return fail(e);
  }
}
