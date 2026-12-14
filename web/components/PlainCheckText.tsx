import { plainCheck } from "@agent/checkwords";

/** One check as a plain sentence. The stored text stays available on hover. */
export function PlainCheckText({ k, decimals, symbol }: { k: { name: string; pass: boolean; detail: string }; decimals: number | null; symbol: string }) {
  const p = plainCheck(k.name, k.pass, k.detail, decimals, symbol);
  return (
    <span title={k.detail}>
      <strong>{p.title}.</strong> <span className="text-sm text-muted">{p.sentence}</span>
    </span>
  );
}
