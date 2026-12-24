import { dollarFigure } from "./units.js";
const SLOT_MINUTES = 30;

/** The next half hour mark after `now`, as HH:MM in UTC. The agent runs on those marks. */
export function nextCheck(now: Date = new Date()): string {
  const ms = SLOT_MINUTES * 60_000;
  const next = new Date((Math.floor(now.getTime() / ms) + 1) * ms);
  return next.toISOString().slice(11, 16);
}

/** True within `minutes` after a half hour mark, when the timer itself starts the run. */
export const nearSlot = (now: Date, minutes = 1): boolean => now.getTime() % (SLOT_MINUTES * 60_000) < minutes * 60_000;

/** Milliseconds until the next half hour mark. */
export const msToNextSlot = (now: Date): number => SLOT_MINUTES * 60_000 - (now.getTime() % (SLOT_MINUTES * 60_000));

/** What to show for the loss total: the amount, or a plain sentence while nothing has been booked. */
export function lossTotalText(totalUsd: number, now: Date = new Date()): { value: string; note: string | null } {
  return totalUsd > 0
    ? { value: `$${dollarFigure(totalUsd)}`, note: null }
    : { value: "None yet", note: `No loss booked yet — next check ${nextCheck(now)} UTC` };
}
