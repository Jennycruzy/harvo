import { chipFor } from "@/lib/format";

export function Chip({ code }: { code: string }) {
  const { kind, label } = chipFor(code);
  return <span className={`chip chip-${kind}`}>{label}</span>;
}
