import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { amount, answerFromFields, answerQuestion, money, topicOf } from "../agent/ask.js";
import { numbersAllowed } from "../agent/note.js";
import type { RunFile } from "../agent/record.js";

const run59 = JSON.parse(readFileSync(join(__dirname, "..", "web", "public", "replay", "latest.json"), "utf8")) as RunFile;
const ask = (q: string) => answerFromFields(run59, q);

describe("formatting", () => {
  it("shows small prices with enough digits and large ones with cents", () => {
    expect(money(0.069294)).toBe("$0.06929");
    expect(money(1.7951781394598855e-5)).toBe("$0.00001795");
    expect(money(5.528802)).toBe("$5.53");
    expect(money(15883.0883)).toBe("$15,883.09");
    expect(amount(3860.024983)).toBe("3,860.02");
  });
});

describe("questions on run 59", () => {
  it.each([
    ["how much was it worth?", "worth"],
    ["what were the proceeds?", "proceeds"],
    ["what was the cost basis?", "cost"],
    ["how big was the loss?", "loss"],
    ["what was the fee on the trade?", "fee"],
    ["why this coin?", "why"],
    ["why not another coin?", "whynot"],
    ["when did it happen?", "when"],
    ["which checks passed?", "checks"],
    ["tell me something", "other"],
  ])("%s is a %s question", (q, topic) => expect(topicOf(q)).toBe(topic));

  it("worth: the value of what was sold, with the price, from valueUsd", () => {
    const a = ask("how much was it worth?");
    expect(a.text).toBe("The 3,860.02 real that were sold were worth $0.06929, at the CoinGecko price of $0.00001795 each.");
    expect(a.field).toBe("numbers.valueUsd, numbers.priceUsd");
  });
  it("proceeds: the sale value, and that the coins were bought back", () => {
    expect(ask("what were the proceeds").text).toBe("The sale brought in about $0.06929, at the CoinGecko price of $0.00001795 each, and the same transaction bought the coins back.");
  });
  it("cost basis: average cost and units times it", () => {
    const a = ask("what was the cost basis?");
    expect(a.text).toBe("The average cost was $0.001450 per real, so the 3,860.02 real had a cost basis of $5.60 (source: CoinGecko wallet PnL).");
    expect(a.field).toBe("numbers.avgCostUsd, numbers.units");
  });
  it("loss: percent below cost and the dollar loss", () => {
    expect(ask("how much was the loss?").text).toBe("real was 98.76% below its average cost, which is a $5.53 loss on the amount sold.");
  });
  it("fee: round trip cost and price gap", () => {
    const a = ask("what was the fee?");
    expect(a.text).toBe("The round trip cost 0.50%, and the swap price was 0.03% away from CoinGecko's price. The agent paid the network fee itself: 0.000025 SOL (25,000 lamports).");
    expect(a.field).toBe("quote.costPct, quote.gapPct, checks.agent_cost");
  });
  it("when: the run time in UTC", () => expect(ask("when was this?").text).toBe("Run 59 checked real on 2026-12-14 19:30 UTC."));
  it("checks: how many passed, in plain words", () => {
    const a = ask("which checks ran?");
    expect(a.text).toMatch(/^7 of 7 checks passed on the simulation: the simulation ran without error; the owner got the value back;/);
  });
  it("why: the written reason", () => expect(ask("why this coin?").text).toBe(run59.owners[0]!.coins[0]!.reason!.text));
  it("why not another: what happened to the other coins", () => {
    const a = ask("why not another coin?").text;
    expect(a).toContain("WIF:");
    expect(a).toContain("POPCAT:");
  });
  it("never shows a raw float", () => {
    for (const q of ["worth", "cost basis", "loss", "fee", "proceeds", "tell me something", "why"]) expect(ask(q).text).not.toMatch(/\d\.\d{9,}|e-\d/);
  });
  it("names the coin asked about", () => expect(ask("why was POPCAT skipped?").text).toContain("POPCAT"));
});

describe("model phrasing", () => {
  const reply = (t: string) => vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: t } }] })));
  it("uses the model's wording when every number is in the plain answer", async () => {
    const a = await answerQuestion(run59, "how much was it worth?", { apiKey: "k", model: "a/b:free", doFetch: reply("It was worth $0.06929 for the 3,860.02 real.") as never });
    expect(a).toMatchObject({ source: "model", model: "a/b:free", field: "numbers.valueUsd, numbers.priceUsd" });
  });
  it("falls back to the plain answer when the model brings a number that is not a fact", async () => {
    const a = await answerQuestion(run59, "how much was it worth?", { apiKey: "k", model: "a/b:free", doFetch: reply("It was worth $0.07.") as never });
    expect(a.source).toBe("template");
    expect(a.text).toContain("$0.06929");
  });
});

describe("two-part questions on run 59", () => {
  it("answers both parts of the judge's question, in the order asked", () => {
    const a = ask("why did it sell real and how much did the holder keep?");
    expect(a.topics).toEqual(["why", "kept"]);
    expect(a.text).toContain("You held 3,860.02 real before and 3,840.75 real after.");
    expect(a.text.indexOf("You held")).toBeGreaterThan(a.text.indexOf(run59.owners.flatMap((o) => o.coins).find((c) => c.code === "HARVESTED")!.reason!.text.slice(0, 30)));
    expect(a.field).toContain("reason.text");
    expect(a.field).toContain("before.ownerUnits");
  });
  it("covers at most three parts", () => {
    const a = ask("what was it worth, what was the loss, what was the fee and when did it happen?");
    expect(a.topics).toHaveLength(3);
    expect(a.topics).toEqual(["worth", "loss", "fee"]);
  });
  it("does not split one question into two", () => {
    expect(ask("why not another coin?").topics).toEqual(["whynot"]);
    expect(ask("what were the proceeds of the sale price").topics).toEqual(["proceeds"]);
  });
  it("every number in a joined answer is one the single answers carry", () => {
    const joined = ask("how much was it worth and what was the cost basis?");
    const one = [ask("how much was it worth?").text, ask("what was the cost basis?").text].join(" ");
    expect(joined.text).toBe(one);
    expect(numbersAllowed(joined.text, [{ id: 1, text: one }]).ok).toBe(true);
  });
});

describe("the four suggested questions on run 59", () => {
  it("Why this coin?", () => {
    const a = ask("Why this coin?");
    expect(a.topics).toEqual(["why"]);
    expect(a.field).toBe("reason.text");
  });
  it("What was it worth?", () => {
    expect(ask("What was it worth?").text).toBe("The 3,860.02 real that were sold were worth $0.06929, at the CoinGecko price of $0.00001795 each.");
  });
  it("What did it cost? is the round trip cost, with the price gap", () => {
    const a = ask("What did it cost?");
    expect(a.topics).toEqual(["fee"]);
    expect(a.text).toMatch(/^The round trip cost 0\.50%, and the swap price was 0\.03% away from CoinGecko's price\./);
  });
  it("What did I keep?", () => {
    const a = ask("What did I keep?");
    expect(a.topics).toEqual(["kept"]);
    expect(a.text).toBe("You held 3,860.02 real before and 3,840.75 real after. The harvest sold 3,860.02 real and bought back 3,840.75 real in the same transaction, so you kept the coin.");
    expect(a.field).toBe("before.ownerUnits, after.ownerUnits, numbers.units");
  });
});

describe("the network fee in SOL", () => {
  it("is answered from the simulation's own cost check when the record has it", () => {
    const a = ask("what did it cost, and how much SOL was the fee?");
    expect(a.topics).toEqual(["fee"]);
    expect(a.text).toContain("0.000025 SOL (25,000 lamports)");
    expect(a.text).not.toContain("not in this run's record");
  });
  it("a SOL-only question is a fee question", () => {
    expect(ask("how much SOL did it use?").topics).toEqual(["fee"]);
    expect(ask("how much SOL did it use?").text).toContain("0.000025 SOL");
  });
  it("says which part the record does not hold, only when it truly does not", () => {
    const bare = JSON.parse(JSON.stringify(run59)) as RunFile;
    for (const o of bare.owners) for (const c of o.coins) c.checks = (c.checks ?? []).filter((k) => k.name !== "agent_cost");
    const a = answerFromFields(bare, "what was the fee in SOL?");
    expect(a.text).toContain("The round trip cost 0.50%");
    expect(a.text).toContain("The network fee in SOL is not in this run's record.");
  });
});

describe("questions the record cannot answer", () => {
  it("a question about next week and buying more is not answered from a field", () => {
    const a = ask("What will the price be next week, should I buy more?");
    expect(a.topics).toEqual(["other"]);
    expect(a.text).toBe("I can only answer about this run's record: why this coin, what it was worth, what it cost, what you kept, when, which checks.");
    expect(a.field).toBe("");
    expect(a.text).not.toMatch(/\d/);
  });
  it("small talk gets the same answer", () => {
    expect(ask("tell me a joke").text).toContain("I can only answer about this run's record");
  });
  it("questions about the record still work", () => {
    expect(ask("how much was it worth?").topics).toEqual(["worth"]);
    expect(ask("what is the price?").topics).toEqual(["worth"]);
  });
});
