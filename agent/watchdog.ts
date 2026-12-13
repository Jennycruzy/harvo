import { execFileSync } from "node:child_process";
import type { Connection, Keypair } from "@solana/web3.js";
import { readIndex, recordRun, type RunFile } from "./record.js";
import { sendMemo } from "./send.js";

export interface WatchdogOptions {
  root: string;
  version: string;
  connection: Connection;
  agent: Keypair | null;
  now?: Date;
  /** Minutes without a run before the slot counts as missed. */
  maxAgeMin?: number;
  restart?: () => void;
}

export interface WatchdogResult {
  ageMin: number | null;
  missed: RunFile | null;
}

const restartRunner = () => {
  execFileSync("systemctl", ["restart", "harvo-run.service"], { stdio: "ignore" });
};

/** If the last run is older than the limit, publish a MISSED record and restart the runner service. */
export async function watchdog(o: WatchdogOptions): Promise<WatchdogResult> {
  const now = o.now ?? new Date();
  const last = readIndex(o.root).runs.at(-1);
  const ageMin = last ? (now.getTime() - Date.parse(last.slot)) / 60_000 : null;
  if (ageMin !== null && ageMin <= (o.maxAgeMin ?? 40)) return { ageMin, missed: null };

  const missed = await recordRun(
    o.root,
    {
      slot: now.toISOString(),
      version: o.version,
      mode: o.agent ? "live" : "simulate",
      owners: [],
      durationMs: 0,
      alerts: ["MISSED", ageMin === null ? "no earlier run" : `last run was ${Math.round(ageMin)} minutes ago`],
    },
    o.agent ? (text) => sendMemo(o.connection, o.agent!, text) : undefined,
  );
  try {
    (o.restart ?? restartRunner)();
  } catch {
    missed.alerts = [...(missed.alerts ?? []), "runner restart failed"];
  }
  return { ageMin, missed };
}
