export interface StreamPrice {
  priceUsd: number;
  poolAddress: string;
  at: number;
}

type WS = {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
};

/**
 * One price from CoinGecko's WebSocket for a Solana token's top pool. Resolves to null when the
 * stream does not answer in time, so the caller can fall back to the REST price and say so.
 */
export function streamPrice(apiKey: string, mint: string, timeoutMs = 5000, open: (url: string) => WS = (u) => new WebSocket(u) as unknown as WS): Promise<StreamPrice | null> {
  return new Promise((resolve) => {
    let done = false;
    let ws: WS | null = null;
    const finish = (v: StreamPrice | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        /* already closed */
      }
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    const id = JSON.stringify({ channel: "OnchainSimpleTokenPrice" });
    try {
      ws = open(`wss://stream.coingecko.com/v1?x_cg_pro_api_key=${apiKey}`);
    } catch {
      finish(null);
      return;
    }
    ws.onopen = () => ws!.send(JSON.stringify({ command: "subscribe", identifier: id }));
    ws.onerror = () => finish(null);
    ws.onclose = () => finish(null);
    ws.onmessage = (e) => {
      let j: Record<string, unknown>;
      try {
        j = JSON.parse(String(e.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (j.type === "confirm_subscription") {
        ws!.send(JSON.stringify({ command: "message", identifier: id, data: JSON.stringify({ "network_id:token_addresses": [`solana:${mint}`], action: "set_tokens" }) }));
      } else if (typeof j.c === "string" && j.c.startsWith("G") && j.ta === mint && typeof j.p === "number" && j.p > 0) {
        finish({ priceUsd: j.p, poolAddress: String(j.pa ?? ""), at: Number(j.t ?? 0) });
      }
    };
  });
}
