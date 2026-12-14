import { chipForState } from "@/lib/format";

export function Chip({ code, state }: { code: string; state?: string | null }) {
  const { kind, label } = chipForState(code, state);
  return <span className={`chip chip-${kind}`}>{label}</span>;
}
