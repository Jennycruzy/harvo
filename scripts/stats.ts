// Prints the headline numbers, computed from the run files only.
// Usage: npm run stats [-- --dir <folder>]
//        npm run stats -- --dir <folder> --write-readme   (rewrites the block between the stats markers in README.md)
import { readFileSync, writeFileSync } from "node:fs";
import { replaceStats, statsBlock } from "../agent/readmestats.js";
import { stats } from "../agent/record.js";

const i = process.argv.indexOf("--dir");
const root = i >= 0 ? process.argv[i + 1]! : process.env.DATA_DIR ?? ".";
const s = stats(root);
console.log(`slots run: ${s.slotsRun}`);
console.log(`harvests: ${s.harvests}${s.testHarvests ? ` (plus ${s.testHarvests} setup-day test, no loss booked)` : ""}`);
console.log(`receipts: ${s.receipts} of ${s.runs} runs anchored (own memo or a repair)`);
console.log(`missed slots: ${s.missed}`);
console.log(`loss booked: $${s.lossBookedUsd.toFixed(2)}`);
console.log(`first run: ${s.firstSlot ?? "none yet"}`);
console.log(`last run: ${s.lastSlot ?? "none yet"}`);

if (process.argv.includes("--write-readme")) {
  const readme = new URL("../README.md", import.meta.url);
  writeFileSync(readme, replaceStats(readFileSync(readme, "utf8"), statsBlock(s, new Date())));
  console.log("README.md updated");
}
