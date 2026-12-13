import { describe, expect, it } from "vitest";
import { canonical, chainHash, GENESIS_HASH, settingsHash, sha256 } from "../agent/hash.js";

describe("hashing", () => {
  it("sorts keys so order does not matter", () => {
    expect(canonical({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}');
    expect(settingsHash({ a: 1, b: 2 })).toBe(settingsHash({ b: 2, a: 1 }));
  });
  it("writes bigints as strings and skips undefined", () => {
    expect(canonical({ n: 5n, u: undefined })).toBe('{"n":"5"}');
  });
  it("matches a known sha256", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("chains: changing any earlier body changes every later hash", () => {
    const h1 = chainHash(GENESIS_HASH, { slot: 1 });
    const h2 = chainHash(h1, { slot: 2 });
    const h1b = chainHash(GENESIS_HASH, { slot: 9 });
    expect(chainHash(h1b, { slot: 2 })).not.toBe(h2);
    expect(chainHash(h1, { slot: 2 })).toBe(h2);
  });
});
