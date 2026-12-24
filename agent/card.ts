import { isTestHarvest } from "./decide.js";
import { isHarvestTx, type HarvestState } from "./landed.js";
import { pctText } from "./pct.js";
import type { CoinRecord, RunFile } from "./record.js";
import { soldMoney } from "./sold.js";
import { unitsShort } from "./units.js";
import { walletLabel } from "./wallets.js";

/** One landed harvest, ready to show and share. Every figure comes from the run file. */
export interface HarvestCard {
  /** "59" for the first harvest of run 59, "66-2" for the second of run 66. */
  id: string;
  run: number;
  symbol: string;
  mint: string;
  line: string;
  loss: string;
  down: string | null;
  kept: string;
  cost: string | null;
  date: string;
  tx: string;
  /** Harvested on the team's own demo wallet, which the card says. */
  demo: boolean;
}

/** The big line on the card, by how far the coin had fallen. */
export function cardLine(lossPct: number | null): string {
  if (lossPct !== null && lossPct >= 90) return "Rekt. Receipted. Still holding.";
  if (lossPct !== null && lossPct >= 30) return "Took the L. Kept the coin.";
  return "Booked the dip. Same bag.";
}

/** Units held after the harvest; the decimals follow from the amount sold. */
function keptUnits(c: CoinRecord): number | null {
  const units = Number(c.numbers.units);
  const amount = Number(c.numbers.amountRaw);
  if (!(units > 0) || !(amount > 0) || c.before?.ownerUnits === undefined || c.after?.ownerUnits === undefined) return null;
  const after = Number(c.after.ownerUnits);
  const back = after - (Number(c.before.ownerUnits) - amount);
  // The coin has to be back in the wallet: a sale that buys back in 31 days, or buys a similar coin, is another story.
  return back >= amount * 0.9 ? after / (amount / units) : null;
}

const cleanSymbol = (s: string): string => {
  // A name is written by the wallet that signed, so what could turn it into a link, a handle or hidden text is dropped.
  const t = [...s.replace(/[\s$@#:/\\.<>\p{C}]/gu, "")];
  return t.length > 12 ? `${t.slice(0, 11).join("")}…` : t.join("");
};

/** The cards of one run: harvests that landed, booked a loss and left the coin in the wallet. */
export function harvestCards(run: RunFile, states: Record<string, HarvestState>): HarvestCard[] {
  const out: HarvestCard[] = [];
  // Every harvest sent takes a number, shown or not, so an address never comes to mean another harvest.
  let place = 0;
  for (const o of run.owners)
    for (const c of o.coins) {
      if (!isHarvestTx(c)) continue;
      place += 1;
      if (isTestHarvest(c) || states[c.tx!.signature] !== "landed" || !(Number(c.numbers.lossUsd) > 0)) continue;
      const kept = keptUnits(c);
      if (kept === null) continue;
      const lossPct = c.numbers.lossPct != null ? Number(c.numbers.lossPct) : null;
      out.push({
        id: place > 1 ? `${run.n}-${place}` : String(run.n),
        run: run.n, symbol: cleanSymbol(c.symbol) || c.mint.slice(0, 4), mint: c.mint, line: cardLine(lossPct), loss: soldMoney(Number(c.numbers.lossUsd)),
        down: lossPct !== null ? pctText(lossPct) : null, kept: unitsShort(kept), cost: c.quote ? pctText(Math.max(0, Number(c.quote.costPct))) : null,
        date: new Date(run.slot).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
        tx: c.tx!.signature, demo: walletLabel(o.owner).kind === "demo",
      });
    }
  return out;
}

export const cardPath = (id: string): string => `/h/${id}`;

/** What the post says. It states what happened and promises nothing. */
export const cardPost = (c: HarvestCard): string =>
  `${c.line}\n\n$${c.symbol}${c.down ? ` was down ${c.down}` : " was down"}. Harvo booked the ${c.loss} loss and bought the coin straight back, in one Solana transaction.`;

export const parseCardId = (id: string): { run: number; k: number } | null => {
  const m = id.match(/^([1-9]\d{0,8})(?:-([1-9]\d?))?$/);
  return m ? { run: Number(m[1]), k: Number(m[2] ?? 1) } : null;
};
