import { describe, expect, it } from "vitest";
import { Listener, newGrants } from "../agent/listen.js";
import { withChainAuthorities } from "../agent/onchain.js";
import { nearSlot } from "../agent/nextcheck.js";
import { runKind } from "../agent/runkind.js";

const MINT = "So11111111111111111111111111111111111111112";
const g = { owner: "A", signature: "S1" };
function setup(o: { at?: string; holdsAfter?: number; maxPerHour?: number } = {}) {
  let runs = 0;
  const l = new Listener({
    connection: {} as never, startRun: async () => { runs++; }, readGrantSig: () => (runs >= (o.holdsAfter ?? 1) ? "S1" : null),
    now: () => new Date(o.at ?? "2026-12-24T12:10:00Z"), sleep: async () => {}, maxPerHour: o.maxPerHour,
  });
  return { l, runs: () => runs };
}

describe("a run right after signing", () => {
  it("runs once and stops when the agent holds the permission", async () => {
    const s = setup();
    expect(await s.l.answer([g])).toBe("ran");
    expect(s.runs()).toBe(1);
    expect(await s.l.answer([g])).toBe("none");
    expect(s.runs()).toBe(1);
  });
  it("runs again when the first run had already read the chain before the signature", async () => {
    const s = setup({ holdsAfter: 2 });
    expect(await s.l.answer([g])).toBe("ran");
    expect(s.runs()).toBe(2);
  });
  it("answers someone who signs just after the timer's run began", async () => {
    const s = setup({ at: "2026-12-24T12:00:40Z", holdsAfter: 2 });
    expect(await s.l.answer([g])).toBe("ran");
  });
  it("leaves it to the timer in the last minutes before the mark, so no scheduled run is lost", async () => {
    const s = setup({ at: "2026-12-24T12:28:30Z" });
    expect(await s.l.answer([g])).toBe("timer");
    expect(s.runs()).toBe(0);
  });
  it("runs once for an owner who signed twice, since only the newest permission counts", async () => {
    const s = setup();
    expect(await s.l.answer([{ owner: "A", signature: "S0" }, g])).toBe("ran");
    expect(s.runs()).toBe(1);
  });
  it("cannot be made to run without end", async () => {
    const s = setup({ holdsAfter: 99, maxPerHour: 4 });
    expect(await s.l.answer([g])).toBe("timer");
    expect(await s.l.answer([g])).toBe("timer");
    expect(s.runs()).toBe(4);
  });
  it("starts from now on a fresh start and ignores transactions without a permission", async () => {
    const c = { getSignaturesForAddress: async () => [{ signature: "NEW", err: null, memo: "[9] harvo run 1 ab" }], getParsedTransaction: async () => { throw new Error("must not read it"); } } as never;
    expect(await newGrants(c, null)).toEqual({ grants: [], last: "NEW" });
    expect(await newGrants(c, "OLD")).toEqual({ grants: [], last: "NEW" });
  });
  it("labels such a run for what it is", () => {
    expect(runKind(600, "signed").label).toBe("Started by a new permission");
    expect(runKind(600).label).toBe("Every 30 minutes on its own");
    expect(nearSlot(new Date("2026-12-24T12:30:05Z"))).toBe(true);
    expect(nearSlot(new Date("2026-12-24T12:31:05Z"))).toBe(false);
  });
});

describe("reading authorities from the mint", () => {
  const info = { gtScore: 60, mintAuthority: "unknown", freezeAuthority: "unknown", isHoneypot: "no", categories: [], categoryIds: [], coingeckoCoinId: null } as const;
  const conn = (data: unknown) => ({ getParsedAccountInfo: async () => ({ value: { owner: { toBase58: () => "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }, data } }) }) as never;
  const read = async (data: unknown) => { const r = await withChainAuthorities(conn(data), MINT, info as never); return [r.info.mintAuthority, r.info.freezeAuthority]; };
  it("reads none, a live one, and leaves an unparsed mint unknown", async () => {
    expect(await read({ parsed: { info: { mintAuthority: null, freezeAuthority: null } } })).toEqual(["no", "no"]);
    expect(await read({ parsed: { info: { mintAuthority: "Key", freezeAuthority: null } } })).toEqual(["yes", "no"]);
    expect(await read(Buffer.from([1]))).toEqual(["unknown", "unknown"]);
  });
  it("does not ask the chain when CoinGecko knows, and stays unknown when the chain does not answer", async () => {
    const boom = { getParsedAccountInfo: async () => { throw new Error("down"); } } as never;
    expect((await withChainAuthorities(boom, MINT, { ...info, mintAuthority: "no", freezeAuthority: "no" } as never)).fromChain).toBe(false);
    expect((await withChainAuthorities(boom, MINT, info as never)).info.mintAuthority).toBe("unknown");
  });
});
