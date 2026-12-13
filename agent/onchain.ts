import { AccountLayout } from "@solana/spl-token";
import { Connection, PublicKey } from "@solana/web3.js";
import type { OnChainState } from "./decide.js";
import { TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "./constants.js";
import { unsupportedExtensions } from "./tokens.js";

/** Delegate and balance of an owner's token account. A missing account reads as empty with no delegate. */
export async function readTokenAccount(c: Connection, ataAddress: string): Promise<OnChainState> {
  const info = await c.getAccountInfo(new PublicKey(ataAddress), "confirmed");
  if (!info || (info.owner.toBase58() !== TOKEN_PROGRAM && info.owner.toBase58() !== TOKEN_2022_PROGRAM)) {
    return { delegate: null, delegatedAmount: 0n, balance: 0n };
  }
  const t = AccountLayout.decode(info.data.subarray(0, AccountLayout.span));
  const hasDelegate = t.delegateOption === 1;
  return {
    delegate: hasDelegate ? t.delegate.toBase58() : null,
    delegatedAmount: hasDelegate ? t.delegatedAmount : 0n,
    balance: t.amount,
  };
}

/** Extensions of a Token-2022 mint; empty for the classic token program. */
export async function readMintExtensions(c: Connection, mint: string): Promise<{ program: string; extensions: string[]; unsupported: string[] }> {
  const res = await c.getParsedAccountInfo(new PublicKey(mint), "confirmed");
  const v = res.value;
  if (!v) throw new Error(`mint ${mint} not found`);
  const program = v.owner.toBase58();
  if (program !== TOKEN_2022_PROGRAM) return { program, extensions: [], unsupported: [] };
  const parsed = (v.data as { parsed?: { info?: { extensions?: Array<{ extension: string }> } } }).parsed;
  const extensions = (parsed?.info?.extensions ?? []).map((e) => e.extension);
  return { program, extensions, unsupported: unsupportedExtensions(extensions) };
}
