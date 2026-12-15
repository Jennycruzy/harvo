import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { count } from "../agent/plural.js";

describe("count", () => {
  it("uses the singular for one and the plural otherwise", () => {
    expect(count(1, "wallet")).toBe("1 wallet");
    expect(count(0, "wallet")).toBe("0 wallets");
    expect(count(2, "wallet")).toBe("2 wallets");
    expect(count(2, "match", "matches")).toBe("2 matches");
  });
});

describe("no (s) in the words people read", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      if (n === "node_modules" || n === ".next" || n.startsWith(".")) return [];
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|md)$/.test(n) ? [p] : [];
    });
  it("finds no word(s) in the code, the pages or the README", () => {
    const root = join(__dirname, "..");
    const hits = [...walk(join(root, "agent")), ...walk(join(root, "web", "app")), ...walk(join(root, "web", "components")), join(root, "README.md")]
      .flatMap((f) => readFileSync(f, "utf8").split("\n").map((l, i) => ({ f, i, l })).filter(({ l }) => /\b(wallet|coin|run|time|check|harvest|permission|account|signature|transaction|token|slot|receipt|hash|file|result|error|owner|day|hour|minute|unit)\(s\)/i.test(l)))
      .map(({ f, i }) => `${f}:${i + 1}`);
    expect(hits).toEqual([]);
  });
});

describe("percents have at most two decimals", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      if (n === "node_modules" || n === ".next" || n.startsWith(".")) return [];
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(n) ? [p] : [];
    });
  it("no component prints a raw loss, gap or cost percent", () => {
    const bad = walk(join(__dirname, "..", "web", "components")).filter((f) => /\{[^}]*\.(lossPct|gapPct|costPct)\}%/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});
