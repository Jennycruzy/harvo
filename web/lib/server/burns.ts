import "server-only";
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { readBurn, type Burn, type ParsedTx } from "@agent/burns";
import { BUYBACK_WALLET, HAND_BURNS, HARVO_CREATOR, HARVO_MINT } from "@agent/constants";
import { mapLimit } from "@agent/pool";
import { rpc } from "./clients";

/** A finalized burn never changes, so each is read from the chain once. */
const kept = new Map<string, Burn | null>();

async function burnOf(signature: string): Promise<Burn | null> {
  if (kept.has(signature)) return kept.get(signature)!;
  const tx = await rpc().getParsedTransaction(signature, { maxSupportedTransactionVersion: 1, commitment: "finalized" } as never);
  const burn = readBurn(signature, tx as ParsedTx | null, HAND_BURNS.includes(signature) ? HARVO_CREATOR : BUYBACK_WALLET ?? "");
  if (tx) kept.set(signature, burn);
  return burn;
}

/** Every burn Harvo made, newest first, and the coins left, all read from the chain. */
export async function loadBurns(): Promise<{ burns: Burn[]; supply: number }> {
  const mint = new PublicKey(HARVO_MINT);
  const auto: string[] = [];
  if (BUYBACK_WALLET) {
    const account = getAssociatedTokenAddressSync(mint, new PublicKey(BUYBACK_WALLET), false, TOKEN_2022_PROGRAM_ID);
    // Strangers can add signatures here by sending dust, so a flood of them is cut off instead of slowing the page.
    for (let before: string | undefined, pages = 0; pages < 5; pages++) {
      const page = await rpc().getSignaturesForAddress(account, { limit: 1000, before }, "finalized");
      auto.push(...page.filter((s) => !s.err).map((s) => s.signature));
      if (page.length < 1000) break;
      before = page.at(-1)!.signature;
    }
  }
  const [supply, burns] = await Promise.all([rpc().getTokenSupply(mint), mapLimit([...new Set([...auto, ...HAND_BURNS])], 5, burnOf)]);
  return {
    supply: Number(supply.value.uiAmountString),
    burns: burns.filter((b): b is Burn => b !== null).sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")),
  };
}
