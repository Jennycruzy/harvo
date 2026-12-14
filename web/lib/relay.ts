import type { VersionedTransaction } from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { AGENT_ADDRESS, COMPUTE_BUDGET_PROGRAM, MEMO_PROGRAM, TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from "../../agent/constants";

const APPROVE_CHECKED = 13;
/** Lighthouse: the assertion program that Phantom and Solflare add to transactions they sign. It can only make a transaction fail. */
const LIGHTHOUSE_PROGRAM = "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95";
const REVOKE = 5;

/** Passes on a transaction the owner signed, but only the kinds this app builds: permission, revoke, memo. */
export function checkRelayable(tx: VersionedTransaction): string | null {
  if (tx.message.addressTableLookups.length) {
    console.warn("send refused: address table lookups");
    return "This transaction is not one Harvo builds.";
  }
  const keys = tx.message.staticAccountKeys.map((k) => k.toBase58());
  for (const ix of tx.message.compiledInstructions) {
    const program = keys[ix.programIdIndex]!;
    if (program === COMPUTE_BUDGET_PROGRAM || program === MEMO_PROGRAM.toBase58() || program === LIGHTHOUSE_PROGRAM) continue;
    // The 31-day option opens the owner's own USDC account if it is missing (create idempotent, paid by the owner).
    if (program === ASSOCIATED_TOKEN_PROGRAM_ID.toBase58() && ix.data[0] === 1 && keys[ix.accountKeyIndexes[0]!] === keys[0]) continue;
    if (program === TOKEN_PROGRAM || program === TOKEN_2022_PROGRAM) {
      const kind = ix.data[0];
      if (kind === REVOKE) continue;
      if (kind === APPROVE_CHECKED && keys[ix.accountKeyIndexes[2]!] === AGENT_ADDRESS) continue;
    }
    console.warn("send refused: program", program, "kind", ix.data[0]);
    return "This transaction is not one Harvo builds.";
  }
  return null;
}

