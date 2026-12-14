import { describe, expect, it } from "vitest";
import { parseTokenInfo } from "../agent/cg.js";
import { fieldText } from "../agent/fieldtext.js";

describe("honeypot flag", () => {
  it("reads the is_honeypot field CoinGecko sends, including its 'unknown' value", () => {
    const info = (v: string) => parseTokenInfo({ data: { attributes: { is_honeypot: v, mint_authority: "no", freeze_authority: "no", gt_score: 50, gt_category_ids: [], categories: [] } } } as never);
    expect(info("unknown").isHoneypot).toBe("unknown");
    expect(info("no").isHoneypot).toBe("no");
    expect(info("yes").isHoneypot).toBe("yes");
  });
  it("says what CoinGecko gives instead of 'unknown'", () => {
    expect(fieldText("isHoneypot", "unknown")).toEqual({ label: "Honeypot flag", text: "CoinGecko gives no honeypot flag for this coin" });
    expect(fieldText("isHoneypot", "no").text).toBe("CoinGecko does not flag this coin as a honeypot");
    expect(fieldText("isHoneypot", "yes").text).toBe("CoinGecko flags this coin as a honeypot");
  });
  it("leaves other fields as they were", () => {
    expect(fieldText("gtScore", 58.9)).toEqual({ label: "gtScore", text: "58.9" });
    expect(fieldText("categories", ["Pump Fun"]).text).toBe('["Pump Fun"]');
  });
});
