import { AccountLayout } from "@solana/spl-token";
import { Connection, PublicKey } from "@solana/web3.js";
import { fillAuthorities, type OnChainState } from "./decide.js";
import type { TokenInfo } from "./types.js";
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

type Authority = TokenInfo["mintAuthority"];

export interface MintFacts {
  program: string;
  extensions: string[];
  unsupported: string[];
  /** Whether the issuer can still mint more or freeze accounts, read from the mint itself. */
  mintAuthority: Authority;
  freezeAuthority: Authority;
}

/** What a mint account says about itself: its token program, Token-2022 extensions, and mint and freeze authority. */
export async function readMintExtensions(c: Connection, mint: string): Promise<MintFacts> {
  const res = await c.getParsedAccountInfo(new PublicKey(mint), "confirmed");
  const v = res.value;
  if (!v) throw new Error(`mint ${mint} not found`);
  const program = v.owner.toBase58();
  const info = (v.data as { parsed?: { info?: Record<string, unknown> } }).parsed?.info;
  // Only a mint that was parsed can say "no": a missing answer stays unknown.
  const authority = (key: string): Authority => (!info || !(key in info) ? "unknown" : info[key] === null ? "no" : "yes");
  const authorities = { mintAuthority: authority("mintAuthority"), freezeAuthority: authority("freezeAuthority") };
  if (program !== TOKEN_2022_PROGRAM) return { program, extensions: [], unsupported: [], ...authorities };
  const extensions = ((info?.extensions ?? []) as Array<{ extension: string }>).map((e) => e.extension);
  return { program, extensions, unsupported: unsupportedExtensions(extensions), ...authorities };
}

/** Token info with the authorities CoinGecko does not know read from the mint. If the mint cannot be read they stay unknown, which fails the token check. */
export async function withChainAuthorities(c: Connection, mint: string, info: TokenInfo): Promise<{ info: TokenInfo; fromChain: boolean }> {
  if (info.mintAuthority !== "unknown" && info.freezeAuthority !== "unknown") return { info, fromChain: false };
  try {
    const chain = await readMintExtensions(c, mint);
    return { info: fillAuthorities(info, chain), fromChain: chain.mintAuthority !== "unknown" && chain.freezeAuthority !== "unknown" };
  } catch {
    return { info, fromChain: false };
  }
}
