import "server-only";
import { parseModels } from "@agent/note";
import type { ReasonOptions } from "@agent/reason";
import { env } from "./env";
export * from "@agent/dryrun";

/** Free models for the plain-English reason, or nothing when no key is set (the template is used then). */
export function reasonOptions(): ReasonOptions | undefined {
  const apiKey = env("OPENROUTER_API_KEY");
  return apiKey ? { apiKey, models: parseModels(env("NOTE_MODEL")), timeoutMs: 12_000 } : undefined;
}
