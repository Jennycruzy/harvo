import "server-only";
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { readBurn, type Burn, type ParsedTx } from "@agent/burns";
import { BUYBACK_MEMO, splitProblem } from "@agent/buyback";
import { parseBuybackState, type BuybackState } from "@agent/buybackstate";
import { readFeeSplit } from "@agent/pumpfees";
import { BUYBACK_WALLET, HAND_BURNS, HARVO_CREATOR, HARVO_MINT } from "@agent/constants";
import { mapLimit } from "@agent/pool";
import { rpc } from "./clients";
import { readText } from "./data";

/** A finalized burn never changes, so each is read from the chain once. */
const kept = new Map<string, Burn | null>();
/** One the chain does not know, because it never landed or is seconds old, is asked for again only after ten minutes. */
const unknown = new Map<string, number>();

async function burnOf(signature: string): Promise<Burn | null> {
  if (kept.has(signature)) return kept.get(signature)!;
  if (Date.now() - (unknown.get(signature) ?? 0) < 600_000) return null;
  const tx = await rpc().getParsedTransaction(signature, { maxSupportedTransactionVersion: 1, commitment: "finalized" } as never);
  const burn = readBurn(signature, tx as ParsedTx | null, HAND_BURNS.includes(signature) ? HARVO_CREATOR : BUYBACK_WALLET ?? "");
  if (tx) { kept.set(signature, burn); unknown.delete(signature); } else unknown.set(signature, Date.now());
  return burn;
}

/** Every burn Harvo made, newest first, and the coins left, all read from the chain. */
export async function loadBurns(): Promise<{ burns: Burn[]; supply: number; split: boolean; state: BuybackState | null }> {
  const mint = new PublicKey(HARVO_MINT);
  const state = BUYBACK_WALLET ? parseBuybackState(await readText("state/buyback.json").catch(() => null)) : null;
  // The buyback writes down each burn it sends, so nobody can push one out of sight. The chain still decides what counts.
  const auto: string[] = [...(state?.burns ?? [])];
  if (BUYBACK_WALLET) {
    const account = getAssociatedTokenAddressSync(mint, new PublicKey(BUYBACK_WALLET), false, TOKEN_2022_PROGRAM_ID);
    // The newest one may not be written down yet. Strangers can add signatures here, so only a few with our memo are read.
    const page = await rpc().getSignaturesForAddress(account, { limit: 200 }, "finalized");
    auto.push(...page.filter((s) => !s.err && s.memo?.includes(BUYBACK_MEMO)).slice(0, 10).map((s) => s.signature));
  }
  const [supply, split, burns] = await Promise.all([rpc().getTokenSupply(mint), BUYBACK_WALLET ? readFeeSplit(rpc(), mint) : null, mapLimit([...new Set([...auto, ...HAND_BURNS])], 5, burnOf)]);
  return {
    state,
    split: Boolean(BUYBACK_WALLET && split && !splitProblem(split.shares, BUYBACK_WALLET)),
    supply: Number(supply.value.uiAmountString),
    burns: burns.filter((b): b is Burn => b !== null).sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")),
  };
}
