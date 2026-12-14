// Prints the headline numbers, computed from the run files only.
// Usage: npm run stats [-- --dir <folder>]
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
