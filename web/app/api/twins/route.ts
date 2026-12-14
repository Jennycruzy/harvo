import { PublicKey } from "@solana/web3.js";
import { findSimilar } from "@agent/similar";
import { cgClient } from "@/lib/server/clients";
import { fail, json, limited } from "@/lib/server/http";

/** Coins in the same CoinGecko category with deep pools and a passing token check. */
export async function GET(req: Request) {
  const blocked = limited(req, "twins", 15);
  if (blocked) return blocked;
  try {
    const mint = new URL(req.url).searchParams.get("mint") ?? "";
    new PublicKey(mint);
    const { twins } = await findSimilar(cgClient(), mint);
    return json({ twins });
  } catch (e) {
    return fail(e);
  }
}
