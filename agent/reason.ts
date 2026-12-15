import { pctText } from "./pct.js";
import { dollarFigure } from "./units.js";
import { displaySentence } from "./decide.js";
import { modelText, numbersAllowed, parseModels, type Fact } from "./note.js";
import type { CoinRecord } from "./record.js";

/** A short plain-English reason for one coin's outcome. It explains a decision that rules already made. */
export interface Reason {
  text: string;
  /** "model" when a free model wrote it, "template" when it was written from the facts by a fixed rule. */
  source: "model" | "template";
  model?: string;
}

export interface ReasonOptions {
  apiKey: string;
  models: string[];
  doFetch?: typeof fetch;
  timeoutMs?: number;
}

const usd = dollarFigure;

/** The numbered facts a reason may use, all taken from the coin's own record. */
type Explained = Pick<CoinRecord, "symbol" | "code" | "sentence" | "numbers" | "quote" | "checks">;

export function reasonFacts(c: Explained, extra: string[] = []): Fact[] {
  const out: string[] = [displaySentence(c)];
  const n = c.numbers;
  if (n.priceUsd != null && n.avgCostUsd != null) out.push(`${c.symbol} price was $${usd(Number(n.priceUsd))} and the average cost was $${usd(Number(n.avgCostUsd))}.`);
  if (n.lossPct != null) {
    const pct = Number(n.lossPct);
    out.push(pct >= 0 ? `${c.symbol} was ${pctText(pct, 1)} below its average cost.` : `${c.symbol} was ${pctText(Math.abs(pct), 1)} above its average cost, so there was no loss.`);
  }
  if (n.lossUsd != null) out.push(`The loss on the amount to sell was $${usd(Number(n.lossUsd))}.`);
  if (n.poolReserveUsd != null) out.push(`The pool held $${Math.round(Number(n.poolReserveUsd)).toLocaleString("en-US")}.`);
  if (c.quote) out.push(`The swap price was ${pctText(c.quote.gapPct)} away from the CoinGecko price and the round trip cost ${pctText(c.quote.costPct)}.`);
  const failing = c.checks?.filter((k) => !k.pass) ?? [];
  if (failing.length) out.push(`These checks failed: ${failing.map((k) => k.name.replaceAll("_", " ")).join(", ")}.`);
  else if (c.checks?.length) out.push(`All ${c.checks.length} checks on the simulation passed.`);
  out.push(...extra);
  return out.map((text, i) => ({ id: i + 1, text }));
}

/** The same facts as plain sentences. Used whenever no model text is available. */
export function templateReason(c: Explained, extra: string[] = []): Reason {
  const facts = reasonFacts(c, extra);
  // The outcome label (for example "SIMULATED, NOTHING SENT.") is shown next to the reason, so the template does not repeat it.
  // The status sentence is already shown above the reason, so the template starts with the numbers.
  const text = facts.slice(1).map((f) => f.text).join(" ") || facts.map((f) => f.text).join(" ");
  return { text, source: "template" };
}

/**
 * Ask free models, in order, to explain the outcome in a few plain sentences. The text is kept only if every
 * number in it is one of the facts. The decision is never an input that can change: this runs after it.
 */
export async function writeReason(c: Explained, o?: ReasonOptions, extra: string[] = []): Promise<Reason> {
  if (o) {
    const facts = reasonFacts(c, extra);
    for (const model of o.models) {
      try {
        const t = await modelText(facts, `Explain in two or three plain sentences why the agent did this with the coin whose ticker is "${c.symbol}" (a name, not a word): what it looked at and why it acted or skipped. Write the ticker in quotes. Do not give advice and do not change the decision.`, { apiKey: o.apiKey, model, doFetch: o.doFetch, timeoutMs: o.timeoutMs });
        if (t && numbersAllowed(t, facts).ok) return { text: t, source: "model", model };
      } catch {
        /* try the next model, then the template */
      }
    }
  }
  return templateReason(c, extra);
}

const MODEL_NAMES: Array<[RegExp, string]> = [
  [/nemotron-3-ultra/i, "Nemotron 3 Ultra"],
  [/nemotron-3\.5-super/i, "Nemotron 3.5 Super"],
  [/gemma-4-31b/i, "Gemma 4 31B"],
];

/** A readable name for a free model id; null when the id is not one we know how to name. */
export const modelName = (id: string | undefined): string | null => MODEL_NAMES.find(([re]) => re.test(id ?? ""))?.[1] ?? null;

/** How the reason was written. `title` is the raw model id, for a hover only. */
export function reasonLabel(r: Reason): { text: string; title?: string } {
  if (r.source !== "model") return { text: "Written from template" };
  return { text: `Explained by AI from the recorded numbers (${modelName(r.model) ?? "a free model"}${modelName(r.model) ? ", free model" : ""})`, title: r.model };
}

/**
 * One run's explainer with a shared time budget for model calls. Each call gets at most the time left;
 * once the budget is spent every later coin gets the template, so a slow model can never hold a run open.
 */
export function budgetedReasons(o: ReasonOptions | undefined, budgetMs: number, now: () => number = Date.now): (c: Explained) => Promise<Reason> {
  let spent = 0;
  return async (c) => {
    const left = budgetMs - spent;
    if (!o || left < 1_000) return templateReason(c);
    const start = now();
    try {
      return await writeReason(c, { ...o, timeoutMs: Math.min(o.timeoutMs ?? left, left) });
    } finally {
      spent += now() - start;
    }
  };
}

/**
 * A stored template reason from before the status sentence was dropped begins with that sentence word for word, and the page
 * shows it just above. This returns the text without the repeat. A model's text, or one that does not start with it, is unchanged.
 */
export function withoutStatusRepeat(r: Reason, c: Pick<CoinRecord, "code" | "sentence" | "numbers">): string {
  if (r.source !== "template") return r.text;
  for (const s of [displaySentence(c), c.sentence]) {
    const plain = s.replace(/^[A-Z][A-Z ,]+\.\s*/, "").trim();
    if (plain && r.text.startsWith(plain) && r.text.length > plain.length) return r.text.slice(plain.length).trim();
  }
  return r.text;
}

/** True when the record holds a reason with words in it. An empty one shows no label and no toggle. */
export const hasReason = (r?: Reason | null): r is Reason => Boolean(r && typeof r.text === "string" && r.text.trim());

/** Free-model options for the reason, from environment variables only. Without OPENROUTER_API_KEY the fixed template is used. The key is never written anywhere. */
export function reasonOptionsFromEnv(env: Record<string, string | undefined>, timeoutMs = 25_000): ReasonOptions | undefined {
  return env.OPENROUTER_API_KEY ? { apiKey: env.OPENROUTER_API_KEY, models: parseModels(env.NOTE_MODEL), timeoutMs } : undefined;
}
