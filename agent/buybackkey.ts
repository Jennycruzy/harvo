import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { sep } from "node:path";

const NAME = "BUYBACK_PRIVATE_KEY";

/**
 * The buyback's key from its own file: a line BUYBACK_PRIVATE_KEY=... as a wallet app exports it, or the number list the
 * Solana tools write. No error here carries any part of what the file holds.
 */
export function readBuybackKey(path: string): Keypair {
  let text: string;
  let open: boolean;
  let inside: boolean;
  try {
    text = readFileSync(path, "utf8");
    open = (statSync(path).mode & 0o077) !== 0;
    inside = realpathSync(path).startsWith(realpathSync(process.cwd()) + sep);
  } catch { throw new Error("the buyback key file cannot be read"); }
  if (open) throw new Error("the buyback key file can be read by others; it must be mode 600");
  if (inside) throw new Error("the buyback key file must be kept outside the app folder");
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith(`${NAME}=`));
  if (lines.length > 1) throw new Error(`the buyback key file has more than one ${NAME} line`);
  const value = (lines.length ? lines[0]!.slice(NAME.length + 1) : text).trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  if (!value) throw new Error("the buyback key file is empty");
  try {
    const bytes = value.startsWith("[") ? Uint8Array.from(JSON.parse(value) as number[]) : bs58.decode(value);
    return Keypair.fromSecretKey(bytes);
  } catch { throw new Error("the buyback key file does not hold a private key"); }
}

/** The buyback spends all the SOL its wallet gets, so it runs only on the one wallet named for it. */
export function buybackKeyFor(path: string, wallet: string | null): Keypair {
  if (!wallet) throw new Error("no buyback wallet is named yet");
  // A key in the shared settings would be handed to every program Harvo starts.
  if (process.env[NAME] !== undefined) throw new Error("the buyback key belongs in its own file, not in the shared settings");
  const key = readBuybackKey(path);
  if (key.publicKey.toBase58() !== wallet) throw new Error("this key belongs to another wallet, not the buyback wallet");
  return key;
}
