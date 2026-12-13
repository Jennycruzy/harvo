import { Connection, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { AGENT_ADDRESS } from "../../agent/constants.js";
import { buildMemoTx, MEMO_CU_LIMIT } from "../../agent/send.js";

const enabled = Boolean(process.env.SOLANA_RPC_URL || process.env.HELIUS_API_KEY);
const url = process.env.SOLANA_RPC_URL || `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`;

describe.skipIf(!enabled)("receipt memo, mainnet simulation, nothing is sent", () => {
  const text = `harvo run 999 ${"ab".repeat(32)}`;

  async function sim(cuLimit?: number) {
    const c = new Connection(url, "confirmed");
    const { blockhash } = await c.getLatestBlockhash("confirmed");
    // The public agent address pays; signatures are not checked in a simulation, so no key is needed.
    const tx = buildMemoTx(new PublicKey(AGENT_ADDRESS), text, blockhash, 50_000, cuLimit);
    return c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
  }

  it("the exact memo transaction the agent sends runs without error", async () => {
    const r = await sim();
    expect(r.value.err).toBeNull();
    expect(r.value.unitsConsumed ?? 0).toBeLessThan(MEMO_CU_LIMIT);
  });

  it("the old 30,000 unit limit would have failed", async () => {
    const r = await sim(30_000);
    expect(r.value.err).not.toBeNull();
  });
});
