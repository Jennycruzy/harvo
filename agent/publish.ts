import { execFileSync } from "node:child_process";

const git = (dir: string, args: string[]): string =>
  execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/**
 * Commit the run files in a clone of the data branch and push them.
 * Returns false when there was nothing new to publish.
 */
export function publishRuns(dir: string, branch: string, message: string, identity: { name: string; email: string }): boolean {
  git(dir, ["add", "runs", "owners", "state"]);
  if (git(dir, ["status", "--porcelain", "runs", "owners", "state"]) === "") return false;
  git(dir, ["-c", `user.name=${identity.name}`, "-c", `user.email=${identity.email}`, "commit", "-q", "-m", message]);
  git(dir, ["push", "-q", "origin", `HEAD:${branch}`]);
  return true;
}
