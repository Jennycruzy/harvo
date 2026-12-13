import { Connection, Keypair, VersionedTransaction } from "@solana/web3.js";
import { loadEnvFile } from "../../agent/env.js";
import { connection, loadKeypair } from "../../agent/rpc.js";

export interface Flags {
  send: boolean;
  args: Map<string, string>;
}

/** Every script here simulates by default. Nothing is sent unless --send is given. */
export function parseFlags(argv: string[]): Flags {
  const args = new Map<string, string>();
  let send = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--send") send = true;
    else if (a.startsWith("--")) args.set(a.slice(2), argv[++i] ?? "");
  }
  return { send, args };
}

export function setup(): { c: Connection } {
  loadEnvFile(process.env.HARVO_ENV ?? ".env");
  return { c: connection() };
}

export const ownerKey = (): Keypair => {
  const p = process.env.OWNER_KEYPAIR_PATH;
  if (!p) throw new Error("OWNER_KEYPAIR_PATH is not set");
  return loadKeypair(p);
};

export const agentKey = (): Keypair => {
  const p = process.env.AGENT_KEYPAIR_PATH;
  if (!p) throw new Error("AGENT_KEYPAIR_PATH is not set");
  return loadKeypair(p);
};

/** Simulate; send only when asked. Returns the signature or null. */
export async function simulateThenMaybeSend(c: Connection, tx: VersionedTransaction, signers: Keypair[], send: boolean, label: string): Promise<string | null> {
  const sim = await c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
  console.log(`${label}: simulation ${sim.value.err ? "FAILED " + JSON.stringify(sim.value.err) : "ok"}, ${sim.value.unitsConsumed ?? 0} units`);
  if (sim.value.err) {
    console.log((sim.value.logs ?? []).slice(-6).join("\n"));
    throw new Error(`${label} would fail`);
  }
  if (!send) {
    console.log(`${label}: SIMULATED, NOTHING SENT (add --send to send)`);
    return null;
  }
  tx.sign(signers);
  const sig = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const st = (await c.getSignatureStatuses([sig])).value[0];
    if (st?.err) throw new Error(`${label} failed on chain: ${JSON.stringify(st.err)}`);
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  console.log(`${label}: sent ${sig}`);
  return sig;
}
