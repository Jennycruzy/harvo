import { walletLabel } from "@agent/wallets";
import { solscanTx } from "@/lib/format";

/** A small header naming the wallet the coins under it belong to. */
/** `compact` is for run cards: the short name on one line. The run page and setup carry the full label. */
export function WalletHead({ owner, className = "mt-4", compact = false }: { owner: string; className?: string; compact?: boolean }) {
  const w = walletLabel(owner);
  return (
    <h3 className={`wallet-head ${className} ${compact ? "text-xs leading-4" : "text-sm"} font-bold`} data-wallet={w.kind} title={w.label}>
      {compact ? w.name : w.label}
      {!compact && w.grantSig ? <> · <a className="font-semibold" href={solscanTx(w.grantSig)} target="_blank" rel="noreferrer">grant ↗</a></> : null}
    </h3>
  );
}
