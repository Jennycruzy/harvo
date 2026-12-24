import { displaySentence } from "@agent/decide";
import { hasReason, reasonLabel, withoutStatusRepeat, type Reason } from "@agent/reason";
import type { CoinRecord } from "@agent/record";
import type { ReactNode } from "react";

/** The plain-English reason for an outcome, with how it was written. Shown only when the record has one with words in it. */
export function ReasonBlock({ reason, symbol, folded = false, coin }: { reason?: Reason | null; symbol?: string; folded?: boolean; coin?: CoinRecord }) {
  if (!hasReason(reason)) return null;
  const text = coin ? withoutStatusRepeat(reason, coin) : reason.text;
  // A template reason that is word for word the sentence above it adds nothing.
  if (coin && !symbol && !folded && reason.source === "template" && text.trim() === displaySentence(coin).trim()) return null;
  const label = reasonLabel(reason);
  if (folded)
    return (
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer font-semibold">Reason written when it was sent</summary>
        <ReasonBlock reason={reason} symbol={symbol} coin={coin} />
      </details>
    );
  return (
    <p className="mt-2 rounded-2xl bg-white p-3 text-sm">
      <strong>{symbol ? `${symbol}.` : "Why."}</strong> {text}
      <span className="mt-1 block text-muted">
        <span title={label.title}>{label.text}</span>. It explains the decision; the rules made it.
      </span>
    </p>
  );
}

/** The coin a card explains: the harvested one, else the first coin. */
export const mainCoin = (coins: CoinRecord[], harvested: CoinRecord[]): CoinRecord | undefined => harvested[0] ?? coins[0];

/** One explanation for the card, and the other coins' behind a toggle. */
export function ReasonSet({ coins, harvested, showOthers = true, states = {}, renderMain }: { coins: CoinRecord[]; harvested: CoinRecord[]; showOthers?: boolean; states?: Record<string, string>; renderMain?: (c: CoinRecord, folded: boolean) => ReactNode }) {
  const folded = (c: CoinRecord) => Boolean(c.tx && states[c.tx.signature] === "did_not_land");
  const main = mainCoin(coins, harvested);
  const others = coins.filter((c) => c !== main && hasReason(c.reason));
  if (!main) return null;
  return (
    <>
      {renderMain ? renderMain(main, folded(main)) : <ReasonBlock reason={main.reason} folded={folded(main)} coin={main} />}
      {showOthers && others.length > 0 ? (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold">Why for the other coins</summary>
          {others.map((c) => <ReasonBlock key={c.mint} reason={c.reason} symbol={c.symbol} folded={folded(c)} coin={c} />)}
        </details>
      ) : null}
    </>
  );
}
