import { Suspense } from "react";
import { modelName, reasonLabel } from "@agent/reason";
import { needsExplaining } from "@agent/reasonnow";
import type { CoinRecord } from "@agent/record";
import { explainNow } from "@/lib/server/reasonnow";
import { ReasonBlock } from "./ReasonBlock";

async function Now({ run, coin, folded }: { run: number; coin: CoinRecord; folded: boolean }) {
  const ai = await explainNow(run, coin);
  if (!ai) return <ReasonBlock reason={coin.reason} folded={folded} coin={coin} />;
  const name = modelName(ai.model);
  return (
    <>
      <p className="mt-2 rounded-2xl bg-white p-3 text-sm" data-testid="reason-now">
        <strong>Why.</strong> {ai.text}
        <span className="mt-1 block text-muted">
          <span title={reasonLabel(ai).title}>Explained by AI now, from the recorded numbers{name ? ` (${name}, free model)` : ""}</span>. It explains the decision; the rules made it.
        </span>
      </p>
      <details className="mt-2 text-sm" data-testid="reason-stored">
        <summary className="cursor-pointer font-semibold">Reason written when it was sent</summary>
        <ReasonBlock reason={coin.reason} coin={coin} />
      </details>
    </>
  );
}

/**
 * The reason for a coin. When the stored one is from the template on a confirmed harvest and a key is set, the page shows a
 * fresh explanation by a free model, written from the recorded numbers only, with the stored one behind a toggle.
 * The stored reason shows at once and is swapped when the model answers.
 */
export function ReasonView({ run, coin, folded = false }: { run: number; coin: CoinRecord; folded?: boolean }) {
  const stored = <ReasonBlock reason={coin.reason} folded={folded} coin={coin} />;
  if (folded || !needsExplaining(coin)) return stored;
  return (
    <Suspense fallback={stored}>
      <Now run={run} coin={coin} folded={folded} />
    </Suspense>
  );
}
