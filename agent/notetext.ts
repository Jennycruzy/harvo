import { TOPUP_LINE } from "./topup.js";

const OLD_BUDGET = "Harvest budget used up. Top up to keep harvesting.";
const times = (n: number): string => `${n} ${n === 1 ? "time" : "times"}`;
const list = (names: string[]): string => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The reason a coin was skipped, shortened for a line that covers several coins. */
export function shortReason(reason: string): string {
  const r = reason.trim();
  if (/^The coin is not down enough against your cost/.test(r)) return "not down enough against your cost";
  if (r === OLD_BUDGET || r.startsWith(TOPUP_LINE)) return "the budget was used, by design: one harvest per grant";
  return r.replace(/\.$/, "");
}

/** One line for coins skipped the same number of times for the same reason: "WIF and POPCAT were skipped 18 times each: not down enough against your cost." */
export function skippedLine(symbols: string[], n: number, reason: string): string {
  // One coin keeps its full sentence.
  if (symbols.length === 1) return `${symbols[0]} was skipped ${times(n)}. ${reason.trim() === OLD_BUDGET ? TOPUP_LINE : reason.trim()}`;
  const each = symbols.length > 1 ? " each" : "";
  return `${list(symbols)} ${symbols.length > 1 ? "were" : "was"} skipped ${times(n)}${each}: ${shortReason(reason)}.`;
}

/**
 * The stored text of a template daily note, read the way new notes are written: no "harvested 0 times", and the coins skipped
 * the same way on one line. A note a model wrote, or any text that is not the template's, is returned as it is. The stored note is never changed.
 */
export function tidyNote(text: string): string {
  const re = /(\S+) was skipped (\d+) times?\. (.*?)(?= \S+ was skipped \d+ times?\. |$)/g;
  const found = [...text.matchAll(re)];
  if (found.length < 2 && !/I harvested 0 times\./.test(text)) return text;
  if (!found.length) return text.replace(" I harvested 0 times.", "");
  const head = text.slice(0, found[0]!.index).replace(/\s*I harvested 0 times\.\s*/, " ").trim();
  const groups = new Map<string, { names: string[]; n: number; reason: string }>();
  for (const m of found) {
    const key = `${m[2]}|${shortReason(m[3]!)}`;
    const g = groups.get(key) ?? { names: [], n: Number(m[2]), reason: m[3]! };
    g.names.push(m[1]!);
    groups.set(key, g);
  }
  return [head, ...[...groups.values()].map((g) => skippedLine(g.names, g.n, g.reason))].filter(Boolean).join(" ");
}
