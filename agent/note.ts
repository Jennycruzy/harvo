import { pctText } from "./pct.js";
import { dollarFigure } from "./units.js";
import { displaySentence, isTestHarvest } from "./decide.js";
import type { RunFile } from "./record.js";
import { shortReason, skippedLine } from "./notetext.js";

export interface Fact {
  id: number;
  text: string;
}

export interface Note {
  text: string;
  source: "template" | "model";
  model?: string;
  /** Wording and counting version of the note. Notes without it were written before the counting fix. */
  v?: number;
}

/** Version written into every new daily note. */
export const NOTE_VERSION = 2;

/** True for a note written before the counting fix (it can say "1 times" or count a day wrongly). */
export const isOlderNote = (n: { v?: number } | null | undefined): boolean => Boolean(n) && (n!.v ?? 1) < NOTE_VERSION;

export const OLDER_NOTE_LABEL = "Older note, written before a counting fix; see the runs for that day.";

const money = (n: number) => `$${dollarFigure(n)}`;
const times = (n: number): string => `${n} ${n === 1 ? "time" : "times"}`;

/** Numbered facts for the last stretch of runs. Every figure comes from the run files. */
export function buildFacts(runs: RunFile[]): Fact[] {
  const live = runs.filter((r) => !r.alerts?.includes("MISSED"));
  const missed = runs.length - live.length;
  const coins = live.flatMap((r) => r.owners.flatMap((o) => o.coins));
  const tests = coins.filter(isTestHarvest);
  const harvested = coins.filter((c) => c.code === "HARVESTED" && !isTestHarvest(c));
  const loss = harvested.reduce((s, c) => s + Number(c.numbers.lossUsd ?? 0), 0);
  const facts: string[] = [`I checked ${times(live.length)} today.`];
  if (missed) facts.push(`${missed} ${missed === 1 ? "slot was" : "slots were"} missed.`);
  if (harvested.length) facts.push(`I harvested ${times(harvested.length)} and booked ${money(loss)} of losses.`);
  if (tests.length) facts.push(`I ran ${tests.length} test ${tests.length === 1 ? "harvest" : "harvests"} to prove the flow; no loss booked.`);
  for (const c of harvested) {
    const cost = c.quote ? ` at a round trip cost of ${pctText(c.quote.costPct)}` : "";
    facts.push(`I sold and bought back ${c.symbol}${cost}.`);
  }
  // One line per coin: how often it was skipped and the reason that came up most.
  const byCoin = new Map<string, Map<string, number>>();
  for (const c of coins) {
    if (c.code === "HARVESTED") continue;
    const why = byCoin.get(c.symbol) ?? new Map<string, number>();
    why.set(c.sentence, (why.get(c.sentence) ?? 0) + 1);
    byCoin.set(c.symbol, why);
  }
  // Coins skipped the same number of times for the same reason share one line.
  const lines = new Map<string, { symbols: string[]; n: number; reason: string }>();
  for (const [symbol, why] of [...byCoin].slice(0, 6)) {
    const total = [...why.values()].reduce((x, y) => x + y, 0);
    const top = [...why].sort((x, y) => y[1] - x[1])[0]![0];
    const key = `${total}|${shortReason(top)}`;
    const l = lines.get(key) ?? { symbols: [], n: total, reason: top };
    l.symbols.push(symbol);
    lines.set(key, l);
  }
  for (const l of lines.values()) facts.push(skippedLine(l.symbols, l.n, l.reason));
  return facts.map((text, i) => ({ id: i + 1, text }));
}

export function templateNote(facts: Fact[]): Note {
  return { text: facts.map((f) => f.text).join(" "), source: "template", v: NOTE_VERSION };
}

const NUM = /\d+(?:[.,]\d+)*/g;

/** Every number in the text must appear in the facts. Anything else is rejected. */
export function numbersAllowed(text: string, facts: Fact[]): { ok: boolean; unknown: string[] } {
  const allowed = new Set(facts.flatMap((f) => f.text.match(NUM) ?? []));
  const unknown = (text.match(NUM) ?? []).filter((n) => !allowed.has(n));
  return { ok: unknown.length === 0, unknown };
}

export interface ModelOptions {
  apiKey: string;
  model: string;
  doFetch?: typeof fetch;
  /** Give up on the request after this many milliseconds. */
  timeoutMs?: number;
}

/** Ask a free OpenRouter model to turn the facts into a short note. Returns null on any problem. */
export async function modelText(facts: Fact[], instruction: string, o: ModelOptions): Promise<string | null> {
  if (!o.model.endsWith(":free")) throw new Error("only free models are allowed");
  const f = o.doFetch ?? fetch;
  const prompt = `${instruction}\nUse only these facts and no other numbers. Plain words, at most 90 words, no advice.\n${facts.map((x) => `${x.id}. ${x.text}`).join("\n")}`;
  try {
    const res = await f("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${o.apiKey}`, "content-type": "application/json" },
      signal: o.timeoutMs ? AbortSignal.timeout(o.timeoutMs) : undefined,
      body: JSON.stringify({ model: o.model, messages: [{ role: "user", content: prompt }], max_tokens: 1200, temperature: 0.2, reasoning: { effort: "low", exclude: true } }),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const t = j.choices?.[0]?.message?.content?.trim();
    return t || null;
  } catch {
    return null;
  }
}

/** Free models to try in order. NOTE_MODEL may hold several ids separated by commas. */
// Nemotron models think before they answer: the request asks for low effort and leaves room for the answer.
export const DEFAULT_NOTE_MODELS = ["nvidia/nemotron-3-ultra-550b-a55b:free", "nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-31b-it:free"];
export const parseModels = (value: string | undefined): string[] => (value ? value.split(",").map((m) => m.trim()).filter(Boolean) : DEFAULT_NOTE_MODELS);

/**
 * The note: text from the first free model whose text passes the number check, otherwise the template.
 * The note records which model wrote it. Rules decide trades either way.
 */
export async function dailyNote(facts: Fact[], opts?: Omit<ModelOptions, "model"> & { model?: string; models?: string[] }): Promise<Note> {
  if (opts) {
    for (const model of opts.models ?? (opts.model ? [opts.model] : [])) {
      try {
        const t = await modelText(facts, "Write a short daily note in the first person about what the agent did.", { apiKey: opts.apiKey, model, doFetch: opts.doFetch, timeoutMs: opts.timeoutMs });
        if (t && numbersAllowed(t, facts).ok) return { text: t, source: "model", model, v: NOTE_VERSION };
      } catch {
        /* a slow or failing model falls through to the next one, then the template */
      }
    }
  }
  return templateNote(facts);
}

/** Facts from one run file, for questions about that run. */
export function runFacts(run: RunFile): Fact[] {
  const out: string[] = [];
  for (const o of run.owners)
    for (const c of o.coins) {
      out.push(`${c.symbol}: ${displaySentence(c)}`);
      const n = c.numbers;
      if (n.priceUsd != null && n.avgCostUsd != null) out.push(`${c.symbol} price was ${Number(n.priceUsd)} and average cost was ${Number(n.avgCostUsd)}.`);
      if (n.lossPct != null) out.push(`${c.symbol} was ${pctText(Number(n.lossPct))} below cost.`);
      if (c.quote && Number.isFinite(Number(c.quote.gapPct)) && Number.isFinite(Number(c.quote.costPct))) out.push(`${c.symbol} swap price gap was ${pctText(Number(c.quote.gapPct))} and cost was ${pctText(Number(c.quote.costPct))}.`);
    }
  if (run.alerts?.length) out.push(run.alerts.join(". "));
  return out.map((text, i) => ({ id: i + 1, text }));
}

/** Answer a question from the run file only. The model is optional; the fallback is the plain facts. */
export async function answerFromRun(run: RunFile, question: string, opts?: ModelOptions): Promise<Note> {
  const facts = runFacts(run);
  const q = question.toLowerCase();
  const mentioned = facts.filter((f) => run.owners.some((o) => o.coins.some((c) => q.includes(c.symbol.toLowerCase()) && f.text.startsWith(c.symbol))));
  const relevant = mentioned.length ? mentioned : facts;
  if (opts) {
    const t = await modelText(relevant, `Answer this question about one agent run: ${question.slice(0, 200)}`, opts);
    if (t && numbersAllowed(t, relevant).ok) return { text: t, source: "model", model: opts.model };
  }
  return { text: relevant.map((f) => f.text).join(" ") || "This run has nothing recorded.", source: "template" };
}
