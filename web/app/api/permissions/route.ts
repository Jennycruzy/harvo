import { PublicKey } from "@solana/web3.js";
import { AGENT_ADDRESS, TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "@agent/constants";
import { rpc } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";
import { parseWallet } from "@/lib/server/portfolio";

/** Token accounts of a wallet where the agent currently holds the permission. */
export async function GET(req: Request) {
  const blocked = limited(req, "perm", 30);
  if (blocked) return blocked;
  try {
    const owner = parseWallet(new URL(req.url).searchParams.get("wallet") ?? "");
    const c = rpc();
    const out: Array<{ mint: string; account: string; delegatedAmount: string; decimals: number; balance: string }> = [];
    for (const program of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
      const res = await c.getParsedTokenAccountsByOwner(owner, { programId: new PublicKey(program) });
      for (const a of res.value) {
        const info = a.account.data.parsed.info;
        if (info.delegate === AGENT_ADDRESS && Number(info.delegatedAmount?.uiAmount ?? 0) > 0) {
          out.push({ mint: info.mint, account: a.pubkey.toBase58(), delegatedAmount: info.delegatedAmount.amount, decimals: info.tokenAmount.decimals, balance: info.tokenAmount.amount });
        }
      }
    }
    return json({ permissions: out });
  } catch (e) {
    return fail(e);
  }
}
