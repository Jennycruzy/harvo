import "server-only";
import { explainer } from "@agent/reasonnow";
import { parseModels } from "@agent/note";
import type { ReasonOptions } from "@agent/reason";
import { env } from "./env";

/** Free models only (the default list and NOTE_MODEL are all ids ending in :free), and only when a key is set on the server. */
function options(): ReasonOptions | undefined {
  const apiKey = env("OPENROUTER_API_KEY");
  const models = parseModels(env("NOTE_MODEL")).filter((m) => m.endsWith(":free"));
  return apiKey && models.length ? { apiKey, models, timeoutMs: 20_000 } : undefined;
}

const WAIT_MS = 12_000;
let ex: ReturnType<typeof explainer> | null = null;
let keyed = false;

/** The model explanation of a recorded coin, or null. Kept per run and coin, in memory. */
export function explainNow(...args: Parameters<ReturnType<typeof explainer>>): ReturnType<ReturnType<typeof explainer>> {
  const o = options();
  if (!o) return Promise.resolve(null);
  if (!ex || !keyed) {
    ex = explainer(o);
    keyed = true;
  }
  // A cached page must not wait for a slow model: after this long the stored reason shows, and the answer, once it arrives, is kept for the next refresh.
  return Promise.race([ex(...args), new Promise<null>((r) => setTimeout(() => r(null), WAIT_MS))]);
}
