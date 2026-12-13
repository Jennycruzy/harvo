/** One swap hop from CoinGecko's wallet trades, in token units and USD prices at the time. */
export interface Trade {
  time: string;
  tx: string;
  fromMint: string;
  toMint: string;
  fromAmount: number;
  toAmount: number;
  priceFromUsd: number;
  priceToUsd: number;
}

/** A harvest the agent made, taken from a run file. The agent wallet sent the legs, so the owner's trade list may not show them. */
export interface HarvestEvent {
  time: string;
  tx: string | null;
  soldUnits: number;
  rebuyUnits: number;
  rebuyPriceUsd: number;
}

export interface CostResult {
  avgCostUsd: number;
  units: number;
}

export interface TradesResponse {
  data: Array<{
    attributes: {
      block_timestamp: string;
      tx_hash: string;
      from_token_address: string;
      to_token_address: string;
      from_token_amount: string;
      to_token_amount: string;
      price_from_in_usd: string;
      price_to_in_usd: string;
      is_anomalous?: boolean;
    };
  }>;
}

export function parseTrades(r: TradesResponse): Trade[] {
  return (r.data ?? [])
    .filter((t) => !t.attributes.is_anomalous)
    .map((t) => ({
      time: t.attributes.block_timestamp,
      tx: t.attributes.tx_hash,
      fromMint: t.attributes.from_token_address,
      toMint: t.attributes.to_token_address,
      fromAmount: Number(t.attributes.from_token_amount),
      toAmount: Number(t.attributes.to_token_amount),
      priceFromUsd: Number(t.attributes.price_from_in_usd),
      priceToUsd: Number(t.attributes.price_to_in_usd),
    }));
}

type Event = { t: number; kind: "buy" | "sell" | "harvest"; units: number; price: number; rebuy?: number };

/**
 * Average-cost method. Walk oldest first: a buy adds units and cost, a sale removes units at the
 * current average. A harvest removes the sold units at the old average and adds the rebought units
 * at the rebuy price. Returns null when there is no position, or when the walk does not explain
 * the units the wallet really holds (for example coins that were transferred in).
 */
export function averageCost(mint: string, trades: Trade[], harvests: HarvestEvent[], heldUnits: number, tolerance = 0.05): CostResult | null {
  const harvestTx = new Set(harvests.map((h) => h.tx).filter((x): x is string => x !== null));
  const events: Event[] = [];
  for (const tr of trades) {
    if (harvestTx.has(tr.tx)) continue;
    if (tr.toMint === mint && tr.toAmount > 0 && tr.priceToUsd > 0) events.push({ t: Date.parse(tr.time), kind: "buy", units: tr.toAmount, price: tr.priceToUsd });
    else if (tr.fromMint === mint && tr.fromAmount > 0) events.push({ t: Date.parse(tr.time), kind: "sell", units: tr.fromAmount, price: tr.priceFromUsd });
  }
  for (const h of harvests) events.push({ t: Date.parse(h.time), kind: "harvest", units: h.soldUnits, price: h.rebuyPriceUsd, rebuy: h.rebuyUnits });
  events.sort((a, b) => a.t - b.t);

  let units = 0;
  let cost = 0;
  for (const e of events) {
    if (e.kind === "buy") {
      units += e.units;
      cost += e.units * e.price;
    } else {
      const avg = units > 0 ? cost / units : 0;
      const removed = Math.min(e.units, units);
      units -= removed;
      cost -= removed * avg;
      if (e.kind === "harvest") {
        units += e.rebuy ?? 0;
        cost += (e.rebuy ?? 0) * e.price;
      }
    }
  }
  if (!(units > 0) || !(cost > 0)) return null;
  if (!(heldUnits > 0) || Math.abs(units - heldUnits) / heldUnits > tolerance) return null;
  return { avgCostUsd: cost / units, units };
}
