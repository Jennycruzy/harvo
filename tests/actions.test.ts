import { describe, expect, it } from "vitest";
import { agentDelegations, dialUrl, dryRunAskActions, dryRunInline, grantActions, pickGrantCoins } from "../agent/actions.js";
import { AGENT_ADDRESS } from "../agent/constants.js";

describe("grant link with no coins named", () => {
  const rows = [
    { mint: "A", symbol: "$AAA", eligible: true, lossUsd: 5 },
    { mint: "B", symbol: "BBB", eligible: false, lossUsd: 500 },
    { mint: "C", symbol: "CCC", eligible: true, lossUsd: 50 },
    ...Array.from({ length: 6 }, (_, i) => ({ mint: `X${i}`, symbol: `X${i}`, eligible: true, lossUsd: 1 + i / 10 })),
  ];
  it("picks eligible coins below cost, biggest loss first, at most five, without the dollar sign", () => {
    const picked = pickGrantCoins(rows);
    expect(picked).toHaveLength(5);
    expect(picked[0]).toEqual({ mint: "C", symbol: "CCC" });
    expect(picked[1]).toEqual({ mint: "A", symbol: "AAA" });
    expect(picked.map((p) => p.mint)).not.toContain("B");
  });
  it("returns nothing when none qualify, so the route can say so in plain words", () => {
    expect(pickGrantCoins([{ mint: "B", symbol: "B", eligible: false, lossUsd: 9 }, { mint: "Z", symbol: "Z", eligible: true, lossUsd: 0 }])).toEqual([]);
  });
});

describe("revoke link with no coins named", () => {
  it("lists the mints where the agent is the delegate with something left", () => {
    expect(agentDelegations([
      { mint: "A", delegate: AGENT_ADDRESS, delegatedAmount: "5" },
      { mint: "B", delegate: "Other", delegatedAmount: "5" },
      { mint: "C", delegate: AGENT_ADDRESS, delegatedAmount: "0" },
      { mint: "D", delegate: null, delegatedAmount: "0" },
      { mint: "A", delegate: AGENT_ADDRESS, delegatedAmount: "9" },
    ])).toEqual(["A"]);
  });
  it("is empty when the agent holds nothing", () => expect(agentDelegations([{ mint: "B", delegate: "Other", delegatedAmount: "5" }])).toEqual([]));
});

describe("action metadata", () => {
  it("offers a budget choice only when the link did not fix one", () => {
    const open = grantActions("/api/actions/grant", "Sign");
    expect(open[0]!.href).toBe("/api/actions/grant?multiple={multiple}");
    expect(open[0]!.parameters).toHaveLength(1);
    const fixed = grantActions("/api/actions/grant?coins=A&multiple=2", "Sign");
    expect(fixed[0]!.href).toBe("/api/actions/grant?coins=A&multiple=2");
    expect(fixed[0]!.parameters).toBeUndefined();
    expect(grantActions("/api/actions/grant?coins=A", "Sign")[0]!.href).toBe("/api/actions/grant?coins=A&multiple={multiple}");
  });

  it("the dry run asks for a wallet and never offers a transaction", () => {
    const a = dryRunAskActions("/api/actions/dry-run");
    expect(a[0]).toMatchObject({ type: "post", href: "/api/actions/dry-run?wallet={wallet}" });
    expect(a.some((x) => x.type === "transaction")).toBe(false);
    const inline = dryRunInline("https://x/i.svg", { description: "SIMULATED, NOTHING SENT.", page: "https://x/app/dry-run?wallet=W" });
    expect(JSON.stringify(inline)).not.toContain('"transaction"');
    expect(inline.links.next.action.links.actions[0]).toMatchObject({ type: "external-link" });
  });

  it("builds a dial.to link", () => {
    expect(dialUrl("https://s.app/api/actions/grant")).toBe("https://dial.to/?action=solana-action%3Ahttps%3A%2F%2Fs.app%2Fapi%2Factions%2Fgrant");
  });
});
