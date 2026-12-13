// Signs the capped permission for the chosen coins and writes the settings file the agent reads.
// Usage: --coins WIF=<mint>,BONK=<mint> [--multiple 1] [--threshold 10] [--min-loss 1] [--max-cost 1] [--country US] [--send]
import { PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { createApproveCheckedInstruction } from "@solana/spl-token";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ata, tokenProgramFor } from "../../agent/build.js";
import { AGENT_ADDRESS, MEMO_PROGRAM } from "../../agent/constants.js";
import { need } from "../../agent/env.js";
import { settingsHash } from "../../agent/hash.js";
import { encodeGrantMemo } from "../../agent/grants.js";
import { readTokenAccount } from "../../agent/onchain.js";
import type { Settings } from "../../agent/types.js";
import { ownerKey, parseFlags, setup, simulateThenMaybeSend } from "./common.js";

const { send, args } = parseFlags(process.argv.slice(2));
const { c } = setup();
const owner = ownerKey();
const multiple = Number(args.get("multiple") ?? "1");
const pairs = (args.get("coins") ?? "").split(",").filter(Boolean).map((p) => p.split("=") as [string, string]);
if (!pairs.length) throw new Error("--coins SYMBOL=MINT,... is required");

const settings: Settings = {
  owner: owner.publicKey.toBase58(),
  coins: [],
  thresholdPct: Number(args.get("threshold") ?? "10"),
  minLossUsd: Number(args.get("min-loss") ?? "1"),
  maxCostPct: Number(args.get("max-cost") ?? "1"),
  country: (args.get("country") as Settings["country"]) ?? "US",
};
const ixs: TransactionInstruction[] = [];
for (const [symbol, mintStr] of pairs) {
  const mint = new PublicKey(mintStr);
  const program = await tokenProgramFor(c, mint);
  const mi: any = await c.getParsedAccountInfo(mint);
  const decimals = mi.value.data.parsed.info.decimals as number;
  const account = ata(mint, owner.publicKey, program);
  const balance = (await readTokenAccount(c, account.toBase58())).balance;
  if (balance === 0n) throw new Error(`${symbol}: the owner holds none`);
  const budget = BigInt(Math.floor(Number(balance) * multiple));
  settings.coins.push({ mint: mintStr, symbol, decimals, ata: account.toBase58(), budget: budget.toString(), pack: "same" });
  ixs.push(createApproveCheckedInstruction(account, mint, new PublicKey(AGENT_ADDRESS), owner.publicKey, budget, decimals, [], program));
}
const hash = settingsHash(settings);
ixs.push(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: owner.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(encodeGrantMemo(settings)) }));
const { blockhash } = await c.getLatestBlockhash("confirmed");
const tx = new VersionedTransaction(new TransactionMessage({ payerKey: owner.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
console.log(`permission: ${settings.coins.map((x) => `${x.symbol} up to ${Number(x.budget) / 10 ** x.decimals}`).join(", ")}; settings hash ${hash}`);
const sig = await simulateThenMaybeSend(c, tx, [owner], send, "grant");
if (sig) {
  const dir = join(need("DATA_DIR"), "owners");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${settings.owner}.json`), JSON.stringify({ settings, hash, grantSig: sig }, null, 2) + "\n");
  console.log(`settings file written for ${settings.owner}`);
}
