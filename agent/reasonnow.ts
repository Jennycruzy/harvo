import { hasReason, writeReason, type Reason, type ReasonOptions } from "./reason.js";
import type { CoinRecord } from "./record.js";

/** A stored reason that was written from the template, on a harvest the chain confirmed: the only kind that is explained again on view. */
export const needsExplaining = (c: Pick<CoinRecord, "code" | "reason">): boolean => c.code === "HARVESTED" && hasReason(c.reason) && c.reason.source !== "model";

type Explained = Parameters<typeof writeReason>[0];
type Write = (c: Explained, o: ReasonOptions) => Promise<Reason>;

const RETRY_AFTER_MS = 10 * 60_000;
const KEEP = 300;

/**
 * Explains a recorded coin again, with a free model, from its recorded numbers only. Every number in the text passed the
 * same check as a stored reason, or the model's text is not used. One answer is kept per run and coin; a miss is
 * not asked again for ten minutes, so a slow model cannot be hit by every page view. The stored record is never touched.
 */
export function explainer(options: ReasonOptions | undefined, write: Write = writeReason, now: () => number = Date.now) {
  const seen = new Map<string, { at: number; value: Promise<Reason | null> }>();
  return async (run: number, c: Explained): Promise<Reason | null> => {
    if (!options) return null;
    const key = `${run}:${c.symbol}:${(c as { mint?: string }).mint ?? ""}`;
    const hit = seen.get(key);
    if (hit && (now() - hit.at < RETRY_AFTER_MS || (await hit.value))) return hit.value;
    if (seen.size >= KEEP) seen.clear();
    const value = write(c, options)
      .then((r) => (r.source === "model" ? r : null))
      .catch(() => null);
    seen.set(key, { at: now(), value });
    return value;
  };
}
