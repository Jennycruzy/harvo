import { describe, expect, it } from "vitest";
import { agentStatus } from "../agent/agentstatus.js";
import type { RunFile } from "../agent/record.js";

const run = (slot: string, owners: number[]) => ({ slot, owners: owners.map((n, i) => ({ owner: `W${i}`, coins: Array.from({ length: n }, () => ({})) })) }) as unknown as RunFile;

describe("agentStatus", () => {
  it("counts the coins and wallets of the run and names the next half hour mark", () => {
    expect(agentStatus(run("2026-12-15T15:30:00.000Z", [1, 3]))).toBe("Watching 4 coins on 2 wallets. Next check 16:00 UTC.");
  });
  it("rolls over midnight and writes singulars", () => {
    expect(agentStatus(run("2026-12-15T23:45:10.000Z", [1]))).toBe("Watching 1 coin on 1 wallet. Next check 00:00 UTC.");
  });
  it("does not count a wallet with no coins", () => {
    expect(agentStatus(run("2026-12-15T10:00:00.000Z", [2, 0]))).toContain("2 coins on 1 wallet");
  });
  it("says nothing for a slot it cannot read", () => expect(agentStatus(run("x", [1]))).toBeNull());
});
