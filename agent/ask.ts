import { displaySentence } from "./decide.js";
import { numbersAllowed, modelText, type Fact, type ModelOptions } from "./note.js";
import type { CoinRecord, RunFile } from "./record.js";

/** A question the run file can answer, and the fields it is answered from. */
export type Topic = "worth" | "proceeds" | "cost" | "loss" | "fee" | "why" | "whynot" | "when" | "checks" | "other";

export interface Answer {
  text: string;
  /** The run fields the answer was taken from, named as they appear in the record. */
  field: string;
  topic: Topic;
  source: "template" | "model";
  model?: string;
}

/** Dollars with enough digits to show a small price: $5.53, $0.0693, $0.0000180. */
export function money(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs === 0) return "$0.00";
  if (abs >= 1) return `${sign}$${abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const d = Math.min(10, -Math.floor(Math.log10(abs)) + 2);
  return `${sign}$${abs.toFixed(d)}`;
}

/** Coin amounts: 3,860.02 and 0.000123. */
export const amount = (n: number): string => n.toLocaleString("en-US", { maximumFractionDigits: n >= 1 ? 2 : 6 });

const pct = (n: number): string => {
  const s = n.toFixed(2);
  return `${s === "-0.00" ? "0.00" : s}%`;
};

const RULES: Array<[Topic, RegExp]> = [
  ["whynot", /why (not|didn'?t|did it not|was .* (skipped|not))|not (another|the other|harvest)|other coin|skipped|nothing to do/],
  ["checks", /\bchecks?\b|simulat|verif|safe|passed/],
  ["proceeds", /proceeds|received|got back|sale price|sold for/],
  ["worth", /worth|value|how much (was|is|were) it|price/],
  ["cost", /cost basis|average cost|avg cost|paid|bought for|cost to (me|us|the owner)|basis/],
  ["loss", /loss|lost|down|below cost|how much did/],
  ["fee", /fee|round.?trip|slippage|cost of (the )?(trade|swap|harvest)|trade cost|charge|spread/],
  ["when", /\bwhen\b|what time|date|how long ago/],
  ["why", /\bwhy\b|reason|explain|how come/],
];

/** Which kind of question this is. The first rule that matches wins. */
export function topicOf(question: string): Topic {
  const q = question.toLowerCase();
  return RULES.find(([, re]) => re.test(q))?.[0] ?? "other";
}

const num = (v: unknown): number | null => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** The coin the question is about: the one named, else the one that was harvested, else the first. */
export function coinFor(run: RunFile, question: string): CoinRecord | null {
  const coins = run.owners.flatMap((o) => o.coins);
  const q = question.toLowerCase();
  return coins.find((c) => q.includes(c.symbol.toLowerCase())) ?? coins.find((c) => c.code === "HARVESTED") ?? coins[0] ?? null;
}

const CHECK_WORDS: Record<string, string> = {
  simulation: "the simulation ran without error",
  return: "the owner got the value back",
  owner_sol: "the owner's SOL did not change",
  agent_clean: "the agent kept nothing",
  owner_outflow: "only the one planned transfer left the owner",
  no_other_debit: "no other account was debited",
  agent_cost: "the agent's own cost stayed under its limit",
};

/** The answer to one question, from the run file only. Every number comes from a recorded field. */
export function answerFromFields(run: RunFile, question: string): Answer {
  const topic = topicOf(question);
  const c = coinFor(run, question);
  const when = `${run.slot.slice(0, 10)} ${run.slot.slice(11, 16)} UTC`;
  if (!c) return { text: "This run has nothing recorded.", field: "owners", topic, source: "template" };
  const n = c.numbers;
  const sym = c.symbol;
  const units = num(n.units);
  const price = num(n.priceUsd);
  const avg = num(n.avgCostUsd);
  const value = num(n.valueUsd);
  const loss = num(n.lossUsd);
  const sold = c.code === "HARVESTED" || c.code === "PENDING";
  const a = (text: string, field: string): Answer => ({ text, field, topic, source: "template" });

  if ((topic === "worth" || topic === "proceeds") && value !== null) {
    const priceBit = price !== null ? `, at the CoinGecko price of ${money(price)} each` : "";
    return a(topic === "worth"
      ? `The ${units !== null ? amount(units) + " " : ""}${sym} that were sold were worth ${money(value)}${priceBit}.`
      : `The sale brought in about ${money(value)}${priceBit}, and the same transaction bought the coins back.`, "numbers.valueUsd" + (price !== null ? ", numbers.priceUsd" : ""));
  }
  if (topic === "cost" && avg !== null) {
    const basis = units !== null ? units * avg : null;
    return a(`The average cost was ${money(avg)} per ${sym}${basis !== null ? `, so the ${amount(units!)} ${sym} had a cost basis of ${money(basis)}` : ""}${n.costSource ? ` (source: ${String(n.costSource)})` : ""}.`, "numbers.avgCostUsd" + (basis !== null ? ", numbers.units" : ""));
  }
  if (topic === "loss" && (loss !== null || num(n.lossPct) !== null)) {
    const p = num(n.lossPct);
    return a(`${sym} was ${p !== null ? `${pct(p)} below its average cost` : "below its average cost"}${loss !== null ? `, which is a ${money(loss)} loss on the amount sold` : ""}${sold ? "" : ", but nothing was sold in this run"}.`, "numbers.lossPct" + (loss !== null ? ", numbers.lossUsd" : ""));
  }
  if (topic === "fee" && c.quote) {
    return a(`The round trip cost ${pct(c.quote.costPct)}, and the swap price was ${pct(c.quote.gapPct)} away from CoinGecko's price. The agent paid the network fee itself.`, "quote.costPct, quote.gapPct");
  }
  if (topic === "when") return a(`Run ${run.n} checked ${sym} on ${when}.`, "slot");
  if (topic === "checks") {
    if (!c.checks?.length) return a(`No simulation was run for ${sym} in this run, so there are no checks. ${displaySentence(c)}`, "checks");
    const pass = c.checks.filter((k) => k.pass).length;
    const names = c.checks.map((k) => CHECK_WORDS[k.name] ?? k.name).join("; ");
    return a(`${pass} of ${c.checks.length} checks passed on the simulation: ${names}.`, "checks");
  }
  if (topic === "whynot") {
    const others = run.owners.flatMap((o) => o.coins).filter((x) => x !== c);
    if (c.code !== "HARVESTED" && others.length === 0) return a(`${sym}: ${displaySentence(c)}`, "sentence");
    const list = (c.code === "HARVESTED" ? others : [c]).map((x) => `${x.symbol}: ${displaySentence(x)}`).join(" ");
    return a(list || "No other coin was checked in this run.", "sentence");
  }
  if (topic === "why") {
    const lead = c.reason?.text ?? `${sym}: ${displaySentence(c)}`;
    return a(lead, c.reason ? "reason.text" : "sentence");
  }
  return a(`${sym}: ${displaySentence(c)}${p2(c)}`, "sentence");
}

function p2(c: CoinRecord): string {
  const p = num(c.numbers.lossPct);
  return p !== null ? ` It was ${pct(p)} ${p < 0 ? "above" : "below"} its average cost.` : "";
}

/**
 * Answer a question about a run. The plain answer comes from the run's fields; a free model may only rephrase it,
 * and its text is used only if every number in it is one of the numbers in the plain answer.
 */
export async function answerQuestion(run: RunFile, question: string, opts?: ModelOptions): Promise<Answer> {
  const plain = answerFromFields(run, question);
  if (!opts) return plain;
  const facts: Fact[] = [{ id: 1, text: plain.text }];
  const t = await modelText(facts, `Rephrase this answer to the question "${question.slice(0, 200)}" in one plain sentence, keeping every figure exactly as written`, opts).catch(() => null);
  if (t && numbersAllowed(t, facts).ok && t.length <= 400) return { ...plain, text: t, source: "model", model: opts.model };
  return plain;
}
