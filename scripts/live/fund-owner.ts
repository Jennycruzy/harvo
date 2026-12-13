// Moves SOL from the agent wallet to the demo owner wallet. Usage: --sol 0.065 [--send]
import { PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { agentKey, parseFlags, setup, simulateThenMaybeSend } from "./common.js";
import { loadKeypair } from "../../agent/rpc.js";

const { send, args } = parseFlags(process.argv.slice(2));
const { c } = setup();
const sol = Number(args.get("sol") ?? "0");
if (!(sol > 0 && sol <= 0.1)) throw new Error("--sol must be between 0 and 0.1");
const agent = agentKey();
const owner = loadKeypair(process.env.OWNER_KEYPAIR_PATH!).publicKey;
const ix = SystemProgram.transfer({ fromPubkey: agent.publicKey, toPubkey: new PublicKey(owner), lamports: Math.round(sol * 1e9) });
const { blockhash } = await c.getLatestBlockhash("confirmed");
const tx = new VersionedTransaction(new TransactionMessage({ payerKey: agent.publicKey, recentBlockhash: blockhash, instructions: [ix] }).compileToV0Message());
await simulateThenMaybeSend(c, tx, [agent], send, `move ${sol} SOL to ${owner.toBase58()}`);
