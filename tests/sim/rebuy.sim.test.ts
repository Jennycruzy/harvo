import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { ata } from "../../agent/build.js";
import { CgClient } from "../../agent/cg.js";
import { USDC_MINT } from "../../agent/constants.js";
import { prepareRebuy } from "../../agent/harvest.js";
import { connection } from "../../agent/rpc.js";
import type { Settings } from "../../agent/types.js";

const enabled = Boolean(process.env.CG_API_KEY && (process.env.SOLANA_RPC_URL || process.env.HELIUS_API_KEY));
const WIF = { symbol: "WIF", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", decimals: 6, ata: "", budget: "0", pack: "wait31" as const };

describe.skipIf(!enabled)("31-day buy back, mainnet simulation, nothing is sent", () => {
  it("spends the owner's USDC under the permission and returns the coin to the owner", async () => {
    const c = connection();
    const cg = new CgClient(process.env.CG_API_KEY!);
    const price = Number((await cg.tokenPrices([WIF.mint])).json.data.attributes.token_prices[WIF.mint]);
    const res = await fetch(`https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${USDC_MINT}/top_holders?holders=20`, { headers: { "x-cg-pro-api-key": process.env.CG_API_KEY! } });
    const holders = ((await res.json()) as { data: { attributes: { holders: Array<{ address: string }> } } }).data.attributes.holders;
    let owner = "";
    for (const h of holders) {
      const info = await c.getAccountInfo(new PublicKey(h.address));
      if (!info?.owner.equals(new PublicKey("11111111111111111111111111111111"))) continue;
      const bal = await c.getTokenAccountBalance(ata(new PublicKey(USDC_MINT), new PublicKey(h.address), new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"))).catch(() => null);
      if (bal && Number(bal.value.amount) > 10_000_000) { owner = h.address; break; }
    }
    expect(owner).not.toBe("");
    const settings: Settings = { owner, coins: [WIF], thresholdPct: 10, minLossUsd: 1, maxCostPct: 1, country: "UK" };
    const r = await prepareRebuy({ connection: c, owner, coin: WIF, settings, usdcRaw: 4_000_000n, priceUsd: price, poolReserveUsd: 3_000_000, withApprove: true, memo: "harvo rebuy test" });
    expect(r.partial.checks?.filter((x) => !x.pass)).toEqual([]);
    expect(r.ok).toBe(true);
    const control = await prepareRebuy({ connection: c, owner, coin: WIF, settings, usdcRaw: 4_000_000n, priceUsd: price, poolReserveUsd: 3_000_000, withApprove: false, memo: "harvo rebuy test" });
    expect(control.ok).toBe(false);
  });
});
