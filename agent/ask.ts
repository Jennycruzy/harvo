import { smallDecimals, unitsShort } from "./units.js";
import { pctText } from "./pct.js";
import { displaySentence } from "./decide.js";
import { numbersAllowed, modelText, type Fact, type ModelOptions } from "./note.js";
import type { CoinRecord, RunFile } from "./record.js";

/** A question the run file can answer, and the fields it is answered from. */
export type Topic = "worth" | "proceeds" | "cost" | "loss" | "fee" | "kept" | "why" | "whynot" | "when" | "checks" | "other";

export interface Answer {
  text: string;
  /** The run fields the answer was taken from, named as they appear in the record. */
  field: string;
  /** The first topic asked about. */
  topic: Topic;
  /** Every topic answered, in the order asked; a two-part question has two. */
  topics: Topic[];
  source: "template" | "model";
  model?: string;
}

/** Dollars with enough digits to show a small price: $5.53, $0.06929, $0.00001795. */
export function money(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs === 0) return "$0.00";
  if (abs >= 1) return `${sign}$${abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const d = smallDecimals(abs);
  return `${sign}$${abs.toFixed(d)}`;
}

/** Coin amounts: 3,860.02 and 0.000123. */
export const amount = (n: number): string => unitsShort(n);

const pct = (n: number): string => pctText(n);

/** What the agent says to a question its record cannot answer. */
export const OUT_OF_SCOPE = "I can only answer about this run's record: why this coin, what it was worth, what it cost, what you kept, when, which checks.";

/** Questions about the future or about what to do are never answered from a field, even when they mention a price or a coin. */
const ADVICE = /\b(will|would be worth|next (day|week|month|year)|tomorrow|in the future|should i|shall i|buy more|sell more|invest|predict|forecast|going to (go|rise|fall)|moon)\b/;

/** The most topics one answer covers. */
export const MAX_TOPICS = 3;

const RULES: Array<[Topic, RegExp]> = [
  ["fee", /what did (it|this|that|the harvest|the trade) cost|how much did (it|this|that|the harvest|the trade) cost/],
  ["kept", /\bkept\b|\bkeep\b|still (hold|have|own)|left with|hold after|did i (end up|get) (with|back)|bought back/],
  ["whynot", /why (not|didn'?t|did it not|was .* (skipped|not))|not (another|the other|harvest)|other coin|skipped|nothing to do/],
  ["checks", /\bchecks?\b|simulat|verif|safe|passed/],
  ["proceeds", /proceeds|received|got back|sale price|sold for/],
  ["worth", /worth|value|how much (was|is|were) it|price/],
  ["cost", /cost basis|average cost|avg cost|paid|bought for|cost to (me|us|the owner)|basis/],
  ["loss", /loss|lost|down|below cost/],
  ["fee", /fee|round.?trip|slippage|cost of (the )?(trade|swap|harvest)|trade cost|charge|spread|\bsol\b|lamports|\bgas\b/],
  ["when", /\bwhen\b|what time|date|how long ago/],
  ["why", /\bwhy\b|reason|explain|how come/],
];

/** Every kind of question in the text, in the order asked, at most MAX_TOPICS. A sale-price question is not also a worth question, and "why not" is not also "why". */
export function topicsOf(question: string): Topic[] {
  const q = question.toLowerCase();
  if (ADVICE.test(q)) return ["other"];
  // A topic with two rules counts once, at its first place in the question.
  const first = new Map<Topic, number>();
  for (const [t, re] of RULES) {
    const at = q.search(re);
    if (at >= 0 && (!first.has(t) || at < first.get(t)!)) first.set(t, at);
  }
  const hits = [...first.entries()];
  const has = (t: Topic) => hits.some(([x]) => x === t);
  const out = hits
    .filter(([t]) => !(t === "why" && has("whynot")) && !(t === "worth" && has("proceeds")) && !(t === "cost" && has("fee") && /what did|how much did/.test(q)))
    .sort((a, b) => a[1] - b[1])
    .map(([t]) => t)
    .slice(0, MAX_TOPICS);
  return out.length ? out : ["other"];
}

/** The first kind of question in the text. */
export const topicOf = (question: string): Topic => topicsOf(question)[0]!;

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

/** The network fee the agent paid, in lamports, from the simulation's own check ("agent paid 25000 lamports, limit 2000000"). Null when the record does not have it. */
function networkFee(c: CoinRecord): number | null {
  const d = c.checks?.find((k) => k.name === "agent_cost")?.detail ?? "";
  const m = /agent paid (\d+) lamports/.exec(d);
  return m ? Number(m[1]) : null;
}

/** Lamports as SOL without trailing zeros: 25000 is 0.000025. */
const solText = (lamports: number): string => String(Number((lamports / 1e9).toFixed(9)));

/** The answer to one question, from the run file only. Every number comes from a recorded field. */
function answerOne(run: RunFile, question: string, topic: Topic): Answer {
  const c = coinFor(run, question);
  const when = `${run.slot.slice(0, 10)} ${run.slot.slice(11, 16)} UTC`;
  if (!c) return { text: "This run has nothing recorded.", field: "owners", topic, topics: [topic], source: "template" };
  const n = c.numbers;
  const sym = c.symbol;
  const units = num(n.units);
  const price = num(n.priceUsd);
  const avg = num(n.avgCostUsd);
  const value = num(n.valueUsd);
  const loss = num(n.lossUsd);
  const sold = c.code === "HARVESTED" || c.code === "PENDING";
  const a = (text: string, field: string): Answer => ({ text, field, topic, topics: [topic], source: "template" });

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
  if (topic === "fee" && (c.quote || networkFee(c) !== null)) {
    const lamports = networkFee(c);
    const asksSol = /\bsol\b|lamports|network fee|\bgas\b|transaction fee/i.test(question);
    const feeText = lamports !== null
      ? `The agent paid the network fee itself: ${solText(lamports)} SOL (${lamports.toLocaleString("en-US")} lamports).`
      : asksSol ? "The network fee in SOL is not in this run's record." : "The agent paid the network fee itself.";
    const cost = c.quote ? `The round trip cost ${pct(c.quote.costPct)}, and the swap price was ${pct(c.quote.gapPct)} away from CoinGecko's price. ` : "";
    return a(`${cost}${feeText}`, [...(c.quote ? ["quote.costPct", "quote.gapPct"] : []), ...(lamports !== null ? ["checks.agent_cost"] : [])].join(", "));
  }
  if (topic === "kept") {
    const dec = num(n.amountRaw) !== null && units !== null && units > 0 ? Math.round(Math.log10(Number(n.amountRaw) / units)) : null;
    const raw = (v: string | undefined) => (v !== undefined && dec !== null ? Number(v) / 10 ** dec : null);
    const before = raw(c.before?.ownerUnits);
    const after = raw(c.after?.ownerUnits);
    if (before !== null && after !== null && units !== null) {
      const bought = after - (before - units);
      return a(`You held ${amount(before)} ${sym} before and ${amount(after)} ${sym} after. The harvest sold ${amount(units)} ${sym} and bought back ${amount(bought)} ${sym} in the same transaction, so you kept the coin.`, "before.ownerUnits, after.ownerUnits, numbers.units");
    }
    return a(sold ? `${sym} was sold and bought back in the same transaction, so you kept the coin. The run does not record the balance before and after.` : `Nothing was sold in this run, so you kept all of your ${sym}.`, "code");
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
  return { text: OUT_OF_SCOPE, field: "", topic: "other", topics: ["other"], source: "template" };
}

/** The answer to a question, from the run file only. A question with up to three parts gets all of them, joined plainly. */
export function answerFromFields(run: RunFile, question: string): Answer {
  const topics = topicsOf(question);
  const parts = topics.map((t) => answerOne(run, question, t));
  if (parts.length === 1) return parts[0]!;
  const fields = [...new Set(parts.flatMap((p) => p.field.split(", ")))].join(", ");
  return { text: parts.map((p) => p.text).join(" "), field: fields, topic: topics[0]!, topics, source: "template" };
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
  if (!opts || plain.topic === "other") return plain;
  const facts: Fact[] = [{ id: 1, text: plain.text }];
  const t = await modelText(facts, `Rephrase this answer to the question "${question.slice(0, 200)}" in one plain sentence, keeping every figure exactly as written`, opts).catch(() => null);
  if (t && numbersAllowed(t, facts).ok && t.length <= 400) return { ...plain, text: t, source: "model", model: opts.model };
  return plain;
}
