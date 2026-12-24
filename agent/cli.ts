import { watchSamples } from "./watch.js";
import { dryRun } from "./dryrun.js";
import { SAMPLE_WALLETS } from "../web/lib/samples.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CgClient } from "./cg.js";
import { loadEnvFile, need } from "./env.js";
import { scanGrants } from "./grants.js";
import { health } from "./health.js";
import { publishState, readState, stateProblems, statePath } from "./buybackstate.js";
import { BUYBACK_WALLET } from "./constants.js";
import { publishRuns } from "./publish.js";
import { connection, loadKeypair } from "./rpc.js";
import { dailyNote, parseModels } from "./note.js";
import { budgetedReasons } from "./reason.js";
import { runSlot } from "./run.js";
import { watchdog } from "./watchdog.js";

const IDENTITY = { name: process.env.GIT_AUTHOR_NAME ?? "Jennycruzy", email: process.env.GIT_AUTHOR_EMAIL ?? "103373316+Jennycruzy@users.noreply.github.com" };

function version(): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function pull(dataDir: string, branch: string): void {
  try {
    execFileSync("git", ["-C", dataDir, "pull", "-q", "--rebase", "origin", branch], { stdio: "ignore" });
  } catch {
    /* work from the local copy; the next push will report a real conflict */
  }
}

async function main() {
  const [cmd = "run"] = process.argv.slice(2);
  loadEnvFile(process.env.HARVO_ENV ?? ".env");
  const dataDir = need("DATA_DIR");
  const branch = process.env.DATA_BRANCH ?? "data";
  const ownersDir = join(dataDir, "owners");
  const c = connection();

  if (cmd === "run") {
    pull(dataDir, branch);
    const live = process.env.HARVO_LIVE === "1";
    const agent = live ? loadKeypair(need("AGENT_KEYPAIR_PATH")) : null;
    const f = await runSlot({
      root: dataDir,
      ownersDir,
      connection: c,
      cg: new CgClient(need("CG_API_KEY")),
      agent,
      scan: () => scanGrants(c, dataDir),
      version: version(),
      priorityMicroLamports: Number(process.env.PRIORITY_FEE_CAP ?? 50_000),
      // Model reasons share 60 s per run; the run itself must finish well inside its 300 s limit.
      explain: budgetedReasons(process.env.OPENROUTER_API_KEY ? { apiKey: process.env.OPENROUTER_API_KEY, models: parseModels(process.env.NOTE_MODEL), timeoutMs: 15_000 } : undefined, 60_000),
      // The three public sample wallets are dry-run side by side for at most 75 s; whatever is slow is skipped and said so.
      watch: () => watchSamples({ wallets: SAMPLE_WALLETS, budgetMs: 75_000, dry: (address) => dryRun(c, new CgClient(need("CG_API_KEY")), address) }),
      writeNote: (facts) => dailyNote(facts, process.env.OPENROUTER_API_KEY ? { apiKey: process.env.OPENROUTER_API_KEY, models: parseModels(process.env.NOTE_MODEL), timeoutMs: 20_000 } : undefined),
    });
    try { publishState(dataDir); } catch (e) { console.error(`buyback state not published: ${(e as Error).message}`); }
    const pushed = publishRuns(dataDir, branch, `Add run ${f.n}`, IDENTITY);
    console.log(`run ${f.n} ${f.mode} recorded${pushed ? " and published" : ""}; coins: ${f.owners.flatMap((o) => o.coins.map((x) => `${x.symbol}=${x.code}`)).join(" ") || "none"}`);
  } else if (cmd === "watchdog") {
    pull(dataDir, branch);
    const live = process.env.HARVO_LIVE === "1";
    const r = await watchdog({ root: dataDir, version: version(), connection: c, agent: live ? loadKeypair(need("AGENT_KEYPAIR_PATH")) : null });
    if (r.missed) publishRuns(dataDir, branch, `Add run ${r.missed.n} (missed slot)`, IDENTITY);
    console.log(r.missed ? `missed slot recorded as run ${r.missed.n}` : `last run ${Math.round(r.ageMin ?? 0)} minutes ago`);
  } else if (cmd === "health") {
    const h = await health(c, dataDir, ownersDir);
    if (BUYBACK_WALLET) h.problems.push(...stateProblems(readState(statePath(dataDir))));
    const out = process.env.HEALTH_FILE ?? "health.json";
    mkdirSync(join(out, ".."), { recursive: true });
    writeFileSync(out, JSON.stringify(h, null, 2) + "\n");
    console.log(h.problems.length ? `problems: ${h.problems.join("; ")}` : "healthy");
  } else {
    throw new Error(`unknown command ${cmd}`);
  }
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
