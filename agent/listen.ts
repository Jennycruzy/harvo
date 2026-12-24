import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PublicKey, type Connection } from "@solana/web3.js";
import { AGENT_ADDRESS } from "./constants.js";
import { loadEnvFile, need } from "./env.js";
import { readGrantTx, settingsFromGrant } from "./grants.js";
import { msToNextSlot } from "./nextcheck.js";
import { mayBeGrant, readNewTx, signaturesSince } from "./newtx.js";
import type { OwnerFile } from "./owners.js";
import { connection } from "./rpc.js";

/**
 * Starts a run soon after an owner signs, instead of making them wait for the next half hour.
 * It only reads the chain and starts the same service the timer starts: it holds no key and takes no requests.
 * If it stops, nothing is lost, because every timer run reads new permissions too.
 */
export interface ListenOptions {
  connection: Connection;
  /** Runs the agent once and resolves when that run has ended. */
  startRun: () => Promise<void>;
  /** The grant signature the agent holds for this owner, or null. */
  readGrantSig: (owner: string) => string | null;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  /** Most runs started here in any hour. Past it, the timer picks new permissions up. */
  maxPerHour?: number;
}

export interface SignedGrant {
  owner: string;
  signature: string;
}

/** New permissions since `last`, oldest first, and the newest signature seen. */
export async function newGrants(c: Connection, last: string | null, agent = AGENT_ADDRESS): Promise<{ grants: SignedGrant[]; last: string | null }> {
  // With nothing to compare to, start from now: older permissions belong to the timer.
  if (last === null) return { grants: [], last: (await c.getSignaturesForAddress(new PublicKey(agent), { limit: 1 }, "confirmed"))[0]?.signature ?? null };
  let done = last;
  const grants: SignedGrant[] = [];
  for (const s of await signaturesSince(c, agent, last)) {
    const tx = mayBeGrant(s) ? await readNewTx(c, s) : null;
    if (tx === "later") break;
    done = s.signature;
    const g = tx ? readGrantTx(tx) : null;
    if (g && settingsFromGrant(g.owner, g.memo, g.approvals, agent)) grants.push({ owner: g.owner, signature: s.signature });
  }
  return { grants, last: done };
}

export class Listener {
  private started: number[] = [];
  constructor(private readonly o: ListenOptions) {}

  /** Runs the agent until it holds every one of these permissions, and leaves them to the timer when that is close or the hour is full. */
  async answer(grants: SignedGrant[]): Promise<"ran" | "timer" | "none"> {
    const now = this.o.now ?? (() => new Date());
    const sleep = this.o.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
    const open = () => grants.filter((g) => this.o.readGrantSig(g.owner) !== g.signature);
    // Only the newest permission of an owner counts; the agent never holds an older one.
    grants = [...new Map(grants.map((g) => [g.owner, g])).values()];
    if (!open().length) return "none";
    for (let i = 0; i < 3 && open().length; i++) {
      // Too close to the mark, a run started here would still be going when the timer fires.
      if (msToNextSlot(now()) < 200_000) return "timer";
      const hourAgo = now().getTime() - 3_600_000;
      this.started = this.started.filter((t) => t > hourAgo);
      if (this.started.length >= (this.o.maxPerHour ?? 10)) return "timer";
      this.started.push(now().getTime());
      await this.o.startRun().catch((e: Error) => console.error(`run did not finish cleanly: ${e.message.slice(0, 160)}`));
      if (open().length) await sleep(5_000);
    }
    return open().length ? "timer" : "ran";
  }
}

const startRunner = () =>
  new Promise<void>((done, fail) => execFile("systemctl", ["start", "harvo-run.service"], (e) => (e ? fail(e) : done())));

async function main() {
  loadEnvFile(process.env.HARVO_ENV ?? ".env");
  const root = need("DATA_DIR");
  const c = connection();
  const listener = new Listener({
    connection: c,
    startRun: startRunner,
    readGrantSig: (owner) => {
      const p = join(root, "owners", `${owner}.json`);
      return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as OwnerFile).grantSig : null;
    },
  });
  let last: string | null = null;
  console.log("listening for new permissions");
  for (;;) {
    try {
      const r = await newGrants(c, last);
      if (r.grants.length) console.log(`${r.grants.length} new, ${await listener.answer(r.grants)}`);
      last = r.last;
    } catch (e) {
      console.error(`read failed, trying again: ${(e as Error).message.slice(0, 160)}`);
    }
    await new Promise((r) => setTimeout(r, 15_000));
  }
}

if (process.argv[1]?.endsWith("listen.ts")) void main();
