import { describe, expect, it } from "vitest";
import { tidyNote, skippedLine } from "../agent/notetext.js";
import { buildFacts } from "../agent/note.js";
import { templateReason, withoutStatusRepeat } from "../agent/reason.js";
import type { RunFile } from "../agent/record.js";

const stored = "I checked 18 times today. I harvested 0 times. real was skipped 18 times. Harvest budget used up. Top up to keep harvesting. WIF was skipped 18 times. The coin is not down enough against your cost, so nothing was done. POPCAT was skipped 18 times. The coin is not down enough against your cost, so nothing was done. FARTCOIN was skipped 18 times. The coin is not down enough against your cost, so nothing was done.";

describe("tidyNote", () => {
  it("drops 'harvested 0 times' and puts coins skipped the same way on one line", () => {
    const t = tidyNote(stored);
    expect(t).toBe("I checked 18 times today. real was skipped 18 times. The budget was used, by design: one harvest per grant. WIF, POPCAT and FARTCOIN were skipped 18 times each: not down enough against your cost.");
    expect(t).not.toContain("harvested 0");
  });
  it("leaves a note that is not the template's alone", () => {
    expect(tidyNote("I booked a loss today and kept every coin.")).toBe("I booked a loss today and kept every coin.");
    expect(tidyNote("I checked 2 times today. I harvested 1 time and booked $5.53 of losses.")).toContain("harvested 1 time");
  });
  it("skippedLine reads for one coin and for several", () => {
    expect(skippedLine(["BONK"], 2, "The swap price differs, so nothing was sent.")).toBe("BONK was skipped 2 times. The swap price differs, so nothing was sent.");
    expect(skippedLine(["A", "B"], 3, "The coin is not down enough against your cost, so nothing was done.")).toBe("A and B were skipped 3 times each: not down enough against your cost.");
  });
});

describe("new notes are written the same way", () => {
  const coin = (symbol: string, code: string, sentence: string) => ({ mint: symbol, symbol, code, sentence, numbers: {}, cg: [] });
  const run = (n: number) => ({ n, slot: "2026-12-15T10:00:00Z", owners: [{ owner: "W", coins: [coin("WIF", "BELOW_THRESHOLD", "The coin is not down enough against your cost, so nothing was done."), coin("POPCAT", "BELOW_THRESHOLD", "The coin is not down enough against your cost, so nothing was done.")] }] }) as unknown as RunFile;
  it("has no 'harvested 0 times' and one line for the skipped coins", () => {
    const text = buildFacts([run(1), run(2)]).map((f) => f.text).join(" ");
    expect(text).not.toContain("harvested 0");
    expect(text).toContain("WIF and POPCAT were skipped 2 times each: not down enough against your cost.");
  });
});

describe("a template reason does not repeat the status sentence", () => {
  const c = { code: "HARVESTED", sentence: "Sold the coin at a loss and bought it back in one transaction.", numbers: { priceUsd: 0.107, avgCostUsd: 0.113 }, symbol: "WIF" } as never;
  it("new template reasons start with the numbers", () => {
    expect(templateReason(c).text.startsWith("Sold the coin at a loss")).toBe(false);
  });
  it("a stored one loses the repeat when it is shown", () => {
    const r = { source: "template" as const, text: "Sold the coin at a loss and bought it back in one transaction. WIF price was $0.107 and the average cost was $0.113." };
    expect(withoutStatusRepeat(r, c)).toBe("WIF price was $0.107 and the average cost was $0.113.");
    expect(withoutStatusRepeat({ source: "model", text: r.text }, c)).toBe(r.text);
  });
});
