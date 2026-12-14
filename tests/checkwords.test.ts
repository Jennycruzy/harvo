import { describe, expect, it } from "vitest";
import { plainCheck } from "../agent/checkwords.js";

describe("plain check words", () => {
  it("says the agent kept nothing", () => {
    expect(plainCheck("agent_clean", true, "agent wSOL 0, agent coin account closed", 6, "WIF").sentence).toBe("The agent kept nothing: no SOL or coins left in its accounts.");
  });
  it("explains the outflow check in a sentence, with the permission signed inside the simulation", () => {
    const s = plainCheck("owner_outflow", true, "transfers from owner accounts: 1, approves: 1, owner signs: true, other token instructions: 0", 6, "WIF").sentence;
    expect(s).toMatch(/Exactly one coin move leaves your accounts/);
    expect(s).toMatch(/signed inside this simulation/);
    expect(s).not.toMatch(/approves|owner signs/);
  });
  it("says the agent used the permission already given in a live record", () => {
    expect(plainCheck("owner_outflow", true, "transfers from owner accounts: 1, approves: 0, owner signs: false, other token instructions: 0", 6, "WIF").sentence).toMatch(/you sign nothing now/);
  });
  it("shows coin units and the least allowed for the return check", () => {
    const s = plainCheck("return", true, "owner balance 164406519698381698 -> 164406519698381698, needs at least 164406519000000000", 9, "POPCAT").sentence;
    expect(s).toMatch(/You hold .* POPCAT before and .* after\. At least .* had to come back/);
  });
  it("says why a failed return check sends nothing", () => {
    expect(plainCheck("return", false, "owner balance 100 -> 90, needs at least 99", 0, "X").sentence).toMatch(/nothing is sent/);
  });
  it("turns lamports into SOL", () => {
    expect(plainCheck("owner_sol", true, "owner SOL 1000000000 -> 1000000000 lamports", null, "X").sentence).toBe("Your SOL stayed at 1 SOL. You pay no fees.");
    expect(plainCheck("agent_cost", true, "agent paid 5000 lamports, limit 2000000", null, "X").sentence).toBe("The agent pays 0.000005 SOL in fees, and its limit is 0.002 SOL.");
  });
  it("keeps the stored text for a check it does not know", () => {
    expect(plainCheck("new_check", true, "stored text", null, "X")).toEqual({ title: "new check", sentence: "stored text" });
  });
});
