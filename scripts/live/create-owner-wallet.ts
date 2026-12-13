// Creates the demo owner wallet key file on the machine that runs the agent.
// Prints the public address only. Refuses to overwrite an existing file.
import { Keypair } from "@solana/web3.js";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { loadEnvFile } from "../../agent/env.js";

loadEnvFile(process.env.HARVO_ENV ?? ".env");
const path = process.env.OWNER_KEYPAIR_PATH;
if (!path) throw new Error("OWNER_KEYPAIR_PATH is not set");
if (existsSync(path)) throw new Error(`${path} already exists; not overwriting`);
const kp = Keypair.generate();
writeFileSync(path, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
chmodSync(path, 0o600);
console.log(`owner wallet created: ${kp.publicKey.toBase58()}`);
console.log("Back up the key file now. It is not in the repository and is never printed.");
