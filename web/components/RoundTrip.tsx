"use client";
import { useEffect, useRef, useState } from "react";
import { HERO_COINS, SAMPLES_PICKED } from "@/lib/samples";
import { count } from "@agent/plural";

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const usd = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const readOn = new Date(`${SAMPLES_PICKED}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ratio = (c: (typeof HERO_COINS)[number]) => Math.max(0.015, c.nowUsd / c.paidUsd);

/**
 * The landing picture: one real wallet's fallen coins, harvested one by one as a labelled simulation.
 * It paints its finished state first (no $0.00), and the movement only walks through the coins when motion is allowed.
 */
export function RoundTrip({ realRun = null }: { realRun?: number | null }) {
  const first = HERO_COINS[0]!;
  const finalTotal = HERO_COINS.reduce((s, c) => s + c.lossUsd, 0);
  const [i, setI] = useState(0);
  const [look, setLook] = useState<"in" | "out">("in");
  const [nowScale, setNowScale] = useState(ratio(first));
  const [loss, setLoss] = useState(first.lossUsd);
  const [total, setTotal] = useState(finalTotal);
  const tok = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let alive = true;
    const count = (from: number, to: number, ms: number, set: (n: number) => void) =>
      new Promise<void>((done) => {
        const t0 = performance.now();
        const f = (t: number) => {
          if (!alive) return done();
          const p = Math.min(1, (t - t0) / ms);
          set(from + (to - from) * (1 - Math.pow(1 - p, 4)));
          if (p < 1) requestAnimationFrame(f); else done();
        };
        requestAnimationFrame(f);
      });
    (async () => {
      await wait(3500);
      while (alive) {
        let run = 0;
        for (let k = 0; k < HERO_COINS.length && alive; k++) {
          const c = HERO_COINS[k]!;
          const from = run || c.lossUsd;
          run += c.lossUsd;
          setLook("out"); await wait(250); if (!alive) return;
          setI(k); setNowScale(1); setLoss(c.lossUsd); setTotal(from); setLook("in");
          await wait(450); setNowScale(ratio(c)); await wait(1100);
          tok.current?.animate([{ transform: "translateX(0)" }, { transform: "translateX(44px)", offset: 0.45 }, { transform: "translateX(44px)", offset: 0.55 }, { transform: "translateX(0)" }], { duration: 1200, easing: "cubic-bezier(0.77,0,0.175,1)" });
          await wait(1200);
          await count(from, run, 900, setTotal);
          await wait(1800);
        }
        await wait(2500);
      }
    })();
    return () => { alive = false; };
  }, []);

  const c = HERO_COINS[i]!;
  const swap = `transition-[opacity,transform,filter] duration-300 ease-[var(--ease-out)] ${look === "out" ? "opacity-0 translate-y-2 blur-[3px]" : ""}`;
  return (
    <div>
    <div className="field p-6 sm:p-9" role="img" aria-label={`Simulation on a real wallet: ${count(HERO_COINS.length, "coin")} below cost, ${usd(finalTotal)} of losses it would book, every coin kept.`}>
      <div className="flex items-start justify-between gap-3 text-[13px] font-medium">
        <span className="opacity-85">A real wallet, read {readOn}. Simulated, nothing sent.</span>
        <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">Simulation</span>
      </div>
      <div className="mt-4 rounded-3xl bg-white p-5 text-ink shadow-[0_30px_60px_-20px_rgba(4,10,60,.55)] sm:p-6" aria-hidden="true">
        <div className={`flex items-center gap-3.5 ${swap}`}>
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[conic-gradient(from_200deg,#FFB547,#FF6B4A,#FFB547)] text-sm font-black text-white">{c.symbol.slice(0, 2).toUpperCase()}</span>
          <div>
            <p className="text-xl font-extrabold tracking-tight">{c.symbol}</p>
            <p className="text-sm text-muted">{fmt(c.units)} coins in this wallet</p>
          </div>
        </div>
        <div className={`mt-5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2.5 text-sm ${swap}`}>
          <span>You paid</span><span className="bar"><i style={{ animation: "none" }} /></span><b>{usd(c.paidUsd)}</b>
          <span>Worth now</span>
          <span className="bar now"><i style={{ animation: "none", transform: `scaleX(${nowScale})`, transition: "transform 1.1s var(--ease-out)" }} /></span>
          <b>{usd(c.nowUsd)}</b>
        </div>
        <div className="mt-5 flex items-center gap-3 rounded-2xl border border-line px-4 py-3.5">
          <div className="min-w-0 flex-1 text-sm"><b className="block text-[15px]">Sell</b>{fmt(c.units)} {c.symbol}</div>
          <div className="relative h-6 w-16 shrink-0"><span ref={tok} className="absolute left-0 top-0.5 size-5 rounded-full bg-cobalt shadow-[0_0_0_4px_var(--cobalt-soft)]" /></div>
          <div className="min-w-0 flex-1 text-right text-sm"><b className="block text-[15px]">Buy back</b>{fmt(c.units)} {c.symbol}</div>
        </div>
        <p className="mt-2 text-xs text-muted">One Solana transaction. Both steps happen together, or neither does.</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="cell"><small className="block text-[13px] text-muted">Loss it would book (simulated)</small><strong className="nowrap block text-[20px] font-black tracking-tight text-[var(--red)] sm:text-[30px]">{usd(loss)}</strong></div>
          <div className="cell"><small className="block text-[13px] text-muted">Still in your wallet</small><strong className="nowrap block text-[20px] font-black tracking-tight text-cobalt sm:text-[30px]">{fmt(c.units)}</strong></div>
        </div>
      </div>
      <div className="mt-5 flex items-baseline justify-between gap-3">
        <span className="text-[15px]">This wallet, {count(HERO_COINS.length, "coin")}</span>
        <strong className="nowrap text-[34px] font-black tracking-[-0.04em] sm:text-[44px]" aria-hidden="true">{usd(total)}</strong>
      </div>
      <div className="mt-2 flex gap-1.5" aria-hidden="true">
        {HERO_COINS.map((x, k) => <span key={x.symbol} className={`h-1.5 w-7 rounded-full transition-colors duration-300 ${k <= i ? "bg-white" : "bg-white/30"}`} />)}
      </div>
    </div>
    {realRun !== null ? <p className="mt-3 text-sm"><a className="font-semibold" href={`/app/runs/${realRun}`}>See the real harvest (run {realRun})</a></p> : null}
    </div>
  );
}
