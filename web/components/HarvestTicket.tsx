import type { CSSProperties } from "react";
import type { HarvestCard } from "@agent/card";

const COBALT = "#1636e8";
const CORAL = "#ff6b4a";
const INK = "#0a1033";
const MUTED = "#4a5175";

/** The Harvo coin on its own, smiling. */
const Coin = ({ size }: { size: string }) => (
  <svg style={{ width: size, height: size }} viewBox="0 0 410 410">
    <circle cx="205" cy="205" r="205" fill={COBALT} />
    <circle cx="205" cy="205" r="168" fill="#fff" />
    <rect x="137" y="130" width="38" height="80" rx="19" fill="#0B1A6E" />
    <rect x="235" y="130" width="38" height="80" rx="19" fill="#0B1A6E" />
    <path d="M125 252Q205 330 285 252" stroke="#0B1A6E" strokeWidth="26" fill="none" strokeLinecap="round" />
  </svg>
);

/** The largest size, up to `max`, at which a line of text still fits the width. */
const fit = (text: string, max: number, width: number) => {
  // Letter widths of the heaviest weight, rounded up; emoji and Chinese characters are full squares.
  const em = [...text].reduce((s, ch) => s + (/[WM@%]/.test(ch) ? 1 : /[A-Z]/.test(ch) ? 0.7 : /[mw]/.test(ch) ? 0.9 : /[a-z0-9$]/.test(ch) ? 0.6 : /[.,\s'!-]/.test(ch) ? 0.3 : 1), 0);
  return Math.min(max, Math.floor(width / em));
};

/**
 * A torn ticket: the coral stub with the loss comes off, the part with the coin stays. Drawn once for both the page and
 * the image, 1200 by 630. `u` turns those units into the size wanted; `stub` animates the tear on the page.
 */
export function HarvestTicket({ card: c, u, stub }: { card: HarvestCard; u: (n: number) => string; stub?: string }) {
  const col: CSSProperties = { display: "flex", flexDirection: "column" };
  const keptText = `${c.kept} ${c.symbol}`;
  const holes = Array.from({ length: 12 }, (_, i) => i);
  return (
    <div style={{ ...col, position: "relative", width: u(1200), height: u(630), background: COBALT, overflow: "hidden", color: INK }}>
      <div style={{ ...col, position: "absolute", left: u(56), top: u(56), width: u(748), height: u(440), background: "#fff", borderTopLeftRadius: u(36), borderBottomLeftRadius: u(36), padding: `${u(40)} ${u(44)}`, justifyContent: "space-between" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ ...col, fontSize: u(66), fontWeight: 900, letterSpacing: "-0.045em", lineHeight: 0.98 }}>{c.line.split(/(?<=\.) /).map((s) => <span key={s} style={{ whiteSpace: "nowrap" }}>{s}</span>)}</div>
          <div style={{ display: "flex", transform: "rotate(-8deg)" }}><Coin size={u(152)} /></div>
        </div>
        <div style={col}>
          <span style={{ fontSize: u(24), fontWeight: 700, color: MUTED, lineHeight: 1.3 }}>Still in the wallet</span>
          <span style={{ fontSize: u(fit(keptText, 56, 660)), fontWeight: 900, color: COBALT, letterSpacing: "-0.035em", lineHeight: 1.15, whiteSpace: "nowrap" }}>{keptText}</span>
        </div>
      </div>
      <div className={stub} style={{ ...col, position: "absolute", left: u(836), top: u(74), width: u(300), height: u(440), background: CORAL, borderTopRightRadius: u(36), borderBottomRightRadius: u(36), padding: `${u(40)} ${u(28)} ${u(36)} ${u(44)}`, justifyContent: "space-between", transform: "rotate(7deg)", transformOrigin: "0% 100%" }}>
        <div style={col}>
          <span style={{ fontSize: u(24), fontWeight: 700, lineHeight: 1.3 }}>Loss booked</span>
          <span style={{ fontSize: u(fit(c.loss, 80, 226)), fontWeight: 900, letterSpacing: "-0.045em", lineHeight: 1.15, whiteSpace: "nowrap" }}>{c.loss}</span>
        </div>
        <div style={col}>
          <span style={{ fontSize: u(fit(`$${c.symbol}`, 42, 226)), fontWeight: 900, letterSpacing: "-0.03em", lineHeight: 1.2, whiteSpace: "nowrap" }}>{`$${c.symbol}`}</span>
          <span style={{ fontSize: u(24), fontWeight: 700, lineHeight: 1.35 }}>{c.date}</span>
          <span style={{ fontSize: u(24), fontWeight: 700, lineHeight: 1.35 }}>{`Run ${c.run}`}</span>
        </div>
        {holes.map((i) => <div key={i} style={{ position: "absolute", left: u(-10), top: u(12 + i * 36), width: u(20), height: u(20), borderRadius: u(10), background: COBALT }} />)}
      </div>
      {holes.map((i) => <div key={i} style={{ position: "absolute", left: u(794), top: u(68 + i * 36), width: u(20), height: u(20), borderRadius: u(10), background: COBALT }} />)}
      <div style={{ display: "flex", position: "absolute", left: u(60), right: u(60), bottom: u(38), justifyContent: "space-between", alignItems: "center", color: "#fff" }}>
        <span style={{ fontSize: u(30), fontWeight: 900, letterSpacing: "-0.025em" }}>Book the loss. Keep the coin.</span>
        <span style={{ fontSize: u(26), fontWeight: 700 }}>{c.demo ? "Harvo demo wallet · useharvo.com" : "useharvo.com"}</span>
      </div>
    </div>
  );
}
