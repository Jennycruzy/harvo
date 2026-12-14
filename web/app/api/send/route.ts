import { VersionedTransaction } from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { AGENT_ADDRESS, COMPUTE_BUDGET_PROGRAM, MEMO_PROGRAM, TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from "@agent/constants";
import { rpc } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";

const APPROVE_CHECKED = 13;
const REVOKE = 5;

/** Passes on a transaction the owner signed, but only the kinds this app builds: permission, revoke, memo. */
function checkRelayable(tx: VersionedTransaction): string | null {
  if (tx.message.addressTableLookups.length) return "Unexpected transaction.";
  const keys = tx.message.staticAccountKeys.map((k) => k.toBase58());
  for (const ix of tx.message.compiledInstructions) {
    const program = keys[ix.programIdIndex]!;
    if (program === COMPUTE_BUDGET_PROGRAM || program === MEMO_PROGRAM.toBase58()) continue;
    // The 31-day option opens the owner's own USDC account if it is missing (create idempotent, paid by the owner).
    if (program === ASSOCIATED_TOKEN_PROGRAM_ID.toBase58() && ix.data[0] === 1 && keys[ix.accountKeyIndexes[0]!] === keys[0]) continue;
    if (program === TOKEN_PROGRAM || program === TOKEN_2022_PROGRAM) {
      const kind = ix.data[0];
      if (kind === REVOKE) continue;
      if (kind === APPROVE_CHECKED && keys[ix.accountKeyIndexes[2]!] === AGENT_ADDRESS) continue;
    }
    return "This transaction is not one Harvo builds.";
  }
  return null;
}

export async function POST(req: Request) {
  const blocked = limited(req, "send", 20);
  if (blocked) return blocked;
  try {
    const { transaction } = (await req.json()) as { transaction: string };
    const tx = VersionedTransaction.deserialize(Buffer.from(transaction, "base64"));
    const problem = checkRelayable(tx);
    if (problem) return json({ error: problem }, 400);
    if (!tx.signatures.some((s) => s.some((b) => b !== 0))) return json({ error: "The transaction is not signed." }, 400);
    const signature = await rpc().sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
    return json({ signature });
  } catch (e) {
    return fail(e);
  }
}
