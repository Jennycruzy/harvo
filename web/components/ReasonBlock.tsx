import { reasonLabel, type Reason } from "@agent/reason";
import type { CoinRecord } from "@agent/record";

/** The plain-English reason for an outcome, with how it was written. Shown only when the record has one. */
export function ReasonBlock({ reason, symbol }: { reason?: Reason | null; symbol?: string }) {
  if (!reason) return null;
  const label = reasonLabel(reason);
  return (
    <p className="mt-2 rounded-2xl bg-white p-3 text-sm">
      <strong>{symbol ? `${symbol}.` : "Why."}</strong> {reason.text}
      <span className="mt-1 block text-muted">
        <span title={label.title}>{label.text}</span>. It explains the decision; the rules made it.
      </span>
    </p>
  );
}

/** The coin a card explains: the harvested one, else the first coin. */
export const mainCoin = (coins: CoinRecord[], harvested: CoinRecord[]): CoinRecord | undefined => harvested[0] ?? coins[0];

/** One explanation for the card, and the other coins' behind a toggle. */
export function ReasonSet({ coins, harvested, showOthers = true }: { coins: CoinRecord[]; harvested: CoinRecord[]; showOthers?: boolean }) {
  const main = mainCoin(coins, harvested);
  const others = coins.filter((c) => c !== main && c.reason);
  if (!main) return null;
  return (
    <>
      <ReasonBlock reason={main.reason} />
      {showOthers && others.length > 0 ? (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold">Why for the other coins</summary>
          {others.map((c) => <ReasonBlock key={c.mint} reason={c.reason} symbol={c.symbol} />)}
        </details>
      ) : null}
    </>
  );
}
