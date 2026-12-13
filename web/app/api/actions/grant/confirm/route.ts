import { PublicKey } from "@solana/web3.js";
import { rpc } from "@/lib/server/clients";
import { actionError, actionJson, actionOptions, icon } from "@/lib/server/actions";
import { grantFromQuery } from "@/lib/server/blink";
import { settingsHash } from "@agent/hash";
import { ata, tokenProgramFor } from "@agent/build";
import type { Settings } from "@agent/types";
import { RegisterError, storeSettings, verifyGrant } from "@/lib/server/register";

export const OPTIONS = actionOptions;

/** After the wallet sends the grant, rebuild the settings from the chain and the link, check them, and store them. */
export async function POST(req: Request) {
  try {
    const { account, signature } = (await req.json()) as { account: string; signature: string };
    const q = new URL(req.url).searchParams;
    const req2 = await grantFromQuery(q, account);
    const c = rpc();
    const tx = await c.getParsedTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    if (!tx || tx.meta?.err) return actionError("The transaction was not found on chain yet. Try again in a moment.", 404);
    const settings: Settings = { owner: account, coins: [], thresholdPct: req2.thresholdPct, minLossUsd: req2.minLossUsd, maxCostPct: req2.maxCostPct, country: "US" };
    for (const k of req2.coins) {
      const mint = new PublicKey(k.mint);
      const program = await tokenProgramFor(c, mint);
      const account2 = ata(mint, new PublicKey(account), program).toBase58();
      const ix = tx.transaction.message.instructions.find((i) => "parsed" in i && (i.parsed as { type?: string; info?: { source?: string } }).type === "approveChecked" && (i.parsed as { info: { source: string } }).info.source === account2);
      if (!ix || !("parsed" in ix)) return actionError(`No permission for ${k.symbol} in that transaction.`);
      const info = (ix.parsed as { info: { tokenAmount: { amount: string; decimals: number } } }).info;
      settings.coins.push({ mint: k.mint, symbol: k.symbol, decimals: info.tokenAmount.decimals, ata: account2, budget: info.tokenAmount.amount, pack: "same" });
    }
    const hash = settingsHash(settings);
    await verifyGrant(settings, hash, signature);
    await storeSettings(settings, hash, signature);
    return actionJson({ type: "completed", icon: icon(req), title: "Permission saved", description: "The agent will pick it up on its next check.", label: "Done" });
  } catch (e) {
    if (e instanceof RegisterError) return actionError(e.message, e.status);
    return actionError("Could not finish saving the permission.", 502);
  }
}
