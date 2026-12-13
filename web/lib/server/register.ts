import "server-only";
import { settingsHash } from "@agent/hash";
import { AGENT_ADDRESS } from "@agent/constants";
import type { Settings } from "@agent/types";
import { rpc } from "./clients";
import { env } from "./env";

export class RegisterError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

/** Checks a signed grant on chain against its settings. Throws a plain-words RegisterError. */
export async function verifyGrant(settings: Settings, hash: string, grantSig: string): Promise<void> {
  if (settingsHash(settings) !== hash) throw new RegisterError("Settings do not match their hash.");
  const tx = await rpc().getParsedTransaction(grantSig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  if (!tx || tx.meta?.err) throw new RegisterError("The grant transaction was not found on chain.");
  const logs = (tx.meta?.logMessages ?? []).join("\n");
  if (!logs.includes(`harvo grant ${hash}`)) throw new RegisterError("The on-chain memo does not carry these settings.");
  if (tx.transaction.message.accountKeys[0]?.pubkey.toBase58() !== settings.owner) throw new RegisterError("The grant was signed by a different wallet.");
  const approvals = tx.transaction.message.instructions.filter((i) => "parsed" in i && (i.parsed as { type?: string }).type === "approveChecked");
  for (const coin of settings.coins) {
    const ok = approvals.some((i) => {
      const p = (i as unknown as { parsed: { info: { source: string; delegate: string; tokenAmount: { amount: string } } } }).parsed.info;
      return p.source === coin.ata && p.delegate === AGENT_ADDRESS && p.tokenAmount.amount === coin.budget;
    });
    if (!ok) throw new RegisterError(`The permission for ${coin.symbol} is not in that transaction.`);
  }
}

/** Stores the settings file on the data branch, where the agent reads it. */
export async function storeSettings(settings: Settings, hash: string, grantSig: string): Promise<void> {
  const repo = env("DATA_REPO");
  const token = env("GH_DATA_TOKEN");
  if (!repo || !token) throw new RegisterError("Recording grants is not set up on this server.", 503);
  const branch = env("DATA_BRANCH") ?? "data";
  const url = `https://api.github.com/repos/${repo}/contents/owners/${settings.owner}.json`;
  const headers = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json" };
  const existing = await fetch(`${url}?ref=${branch}`, { headers });
  const sha = existing.ok ? ((await existing.json()) as { sha: string }).sha : undefined;
  const body = JSON.stringify({ settings, hash, grantSig }, null, 2) + "\n";
  const put = await fetch(url, {
    method: "PUT",
    headers,
    body: JSON.stringify({ message: `Add permission settings for ${settings.owner.slice(0, 6)}`, content: Buffer.from(body).toString("base64"), branch, sha }),
  });
  if (!put.ok) throw new RegisterError("Could not store the settings file.", 502);
}
