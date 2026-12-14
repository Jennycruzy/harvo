import { VersionedTransaction } from "@solana/web3.js";
import { checkRelayable } from "@/lib/relay";
import { rpc } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";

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
    if (/Blockhash not found|block height exceeded|expired/i.test((e as Error).message ?? "")) {
      console.error("api error: send expired:", (e as Error).message.slice(0, 120));
      return json({ error: "The wallet took longer than a minute, so the network no longer accepts this signature. Nothing was sent. Tap Sign again and approve straight away." }, 409);
    }
    return fail(e);
  }
}
