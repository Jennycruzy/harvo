import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nextState, parseBuybackState, publishState, readState, statePath, stateProblems, writeState } from "../agent/buybackstate.js";

const at = new Date("2026-12-24T15:00:00Z");
const S1 = "5".repeat(88), S2 = "4".repeat(88);
const run = (o = {}) => ({ said: "Bought and burned.", failed: false, split: true, sent: S1 as string | null, held: false, ...o });

describe("what the buyback writes down", () => {
  it("keeps every burn once, in order, through runs that sent nothing", () => {
    let s = nextState(null, run(), at);
    s = nextState(s, run({ sent: null, said: "Not enough SOL for a buy yet." }), at);
    s = nextState(nextState(s, run(), at), run({ sent: S2 }), at);
    expect(s.burns).toEqual([S1, S2]);
  });
  it("tells a stopped, a failed and a never started buyback from a healthy one", () => {
    const s = nextState(null, run(), at);
    expect(stateProblems(s, new Date("2026-12-24T16:50:00Z"))).toEqual([]);
    expect(stateProblems(s, new Date("2026-12-24T18:00:00Z"))[0]).toMatch(/180 minutes ago/);
    expect(stateProblems(nextState(s, run({ failed: true, said: "No buy." }), at), at)).toEqual(["buyback: No buy."]);
    expect(stateProblems(null, at)[0]).toMatch(/never run/);
  });
  it("says so when it had SOL and did not buy for a whole day, counted from the first time", () => {
    const hold = run({ sent: null, held: true, said: "No buy: CoinGecko has no price to compare with." });
    const later = new Date("2026-12-25T15:30:00Z");
    const s = nextState(nextState(null, hold, at), hold, later);
    expect(s.heldSince).toBe(at.toISOString());
    expect(stateProblems(s, later)[0]).toMatch(/has not bought since .*CoinGecko has no price/);
    expect(stateProblems(nextState(null, hold, at), at)).toEqual([]);
    expect(nextState(s, run(), later).heldSince).toBeNull();
  });
  it("is copied into the record, and a missing or broken one stops nothing", () => {
    const top = mkdtempSync(join(tmpdir(), "harvo-state-"));
    const data = join(top, "data");
    mkdirSync(data);
    publishState(data);
    expect(existsSync(join(data, "state/buyback.json"))).toBe(false);
    writeState(statePath(data), nextState(null, run(), at));
    publishState(data);
    expect(parseBuybackState(readFileSync(join(data, "state/buyback.json"), "utf8"))!.burns).toEqual([S1]);
    writeFileSync(statePath(data), "{ broken");
    expect(readState(statePath(data))).toBeNull();
    publishState(data);
    rmSync(top, { recursive: true });
  });
  it("reads only signatures from the list", () => {
    expect(parseBuybackState(JSON.stringify({ checkedAt: at, burns: [S1, "<b>", 4] }))!.burns).toEqual([S1]);
    expect(parseBuybackState(null)).toBeNull();
    expect(parseBuybackState("{}")).toBeNull();
  });
});
