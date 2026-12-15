import { describe, expect, it } from "vitest";
import { DEMO_WALLET, HOLDER_GRANT_SIG, HOLDER_WALLET, isHolderWallet, walletLabel } from "../agent/wallets.js";

describe("walletLabel", () => {
  it("names the holder's wallet and links the grant", () => {
    const l = walletLabel(HOLDER_WALLET);
    expect(l.kind).toBe("holder");
    expect(l.label).toBe("A real holder's wallet (signed in Phantom on 14 Dec)");
    expect(l.grantSig).toBe(HOLDER_GRANT_SIG);
    expect(HOLDER_GRANT_SIG.startsWith("5ahqsHCf8C")).toBe(true);
  });
  it("names the demo wallet", () => {
    const l = walletLabel(DEMO_WALLET);
    expect(l.kind).toBe("demo");
    expect(l.label).toBe("Demo wallet (set up by the team)");
    expect(l.name).toBe("Demo wallet");
  });
  it("falls back to a short address for any other wallet", () => {
    expect(walletLabel("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU").label).toBe("Wallet 7xKX…gAsU");
  });
  it("tells the holder apart", () => {
    expect(isHolderWallet(HOLDER_WALLET)).toBe(true);
    expect(isHolderWallet(DEMO_WALLET)).toBe(false);
  });
  it("the holder wallet starts 6eZV and ends 2GqK, the demo wallet starts BUNw", () => {
    expect(HOLDER_WALLET.startsWith("6eZV") && HOLDER_WALLET.endsWith("2GqK")).toBe(true);
    expect(DEMO_WALLET.startsWith("BUNw")).toBe(true);
  });
});
