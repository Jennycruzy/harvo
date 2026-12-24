import { MIN_LOSS_TO_COST, STANDARD_COST_PCT } from "@agent/limits";
import type { CostView } from "@/lib/server/dryrun";
import { pct2, usd } from "@/lib/format";

/** "Costs about $14.02 (3.13%). Books a loss of $447.90." and the limit it needs when that is above the standard one. */
export function CostLine({ cost, className = "" }: { cost: CostView; className?: string }) {
  return (
    <p className={className} data-testid="cost-line">
      Costs about <strong>{usd(Math.max(0, cost.usd))}</strong> ({pct2(cost.pct)} of the {usd(cost.soldUsd)} sold). Books a loss of <strong>{usd(cost.lossUsd)}</strong>.
      {cost.limitPct !== null && cost.limitPct > STANDARD_COST_PCT ? ` You would approve a cost limit of ${cost.limitPct}%, because the pools for this coin charge more than ${STANDARD_COST_PCT}%. The agent still acts only when the loss is at least ${MIN_LOSS_TO_COST} times the cost.` : ""}
    </p>
  );
}
