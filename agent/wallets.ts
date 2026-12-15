/** The two wallets the live agent has acted for. The record holds nothing about who owns a wallet, so these are named here. */
export const HOLDER_WALLET = "6eZVgMDo36XBA3uDZXFWUYLEHKYUnLrtL5w48mxk2GqK";
export const DEMO_WALLET = "BUNwbMn4zG1eU6HHDxPmEPT2ue2EY5PazimFFqiRzeTK";
/** The transaction in which the holder signed the permission (Phantom, 14 Dec). */
export const HOLDER_GRANT_SIG = "5ahqsHCf8CAQTab1BwhRrYZeVLBWPaFQsjJ3rb92DZwsUwyHZGP2kZMQszMNW74DJgezBqc1TxZ72WcBkFeGFvQX";

export type WalletKind = "holder" | "demo" | "other";

export interface WalletLabel {
  kind: WalletKind;
  /** Short name for headers and links. */
  name: string;
  /** Full name with where it came from. */
  label: string;
  /** Transaction to link next to the label, when known. */
  grantSig: string | null;
}

const short = (a: string): string => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

/** One name for a wallet, used on the setup page, run cards, run pages, Replay and the landing page. */
export function walletLabel(owner: string): WalletLabel {
  if (owner === HOLDER_WALLET) return { kind: "holder", name: "A real holder's wallet", label: "A real holder's wallet (signed in Phantom on 14 Dec)", grantSig: HOLDER_GRANT_SIG };
  if (owner === DEMO_WALLET) return { kind: "demo", name: "Demo wallet", label: "Demo wallet (set up by the team)", grantSig: null };
  return { kind: "other", name: `Wallet ${short(owner)}`, label: `Wallet ${short(owner)}`, grantSig: null };
}

/** True when a harvest on this wallet counts as a real holder's. */
export const isHolderWallet = (owner: string): boolean => walletLabel(owner).kind === "holder";
