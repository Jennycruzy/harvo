"use client";
import { pctText } from "@agent/pct";
import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Attribution } from "./Attribution";
import { usePortfolio } from "./Portfolio";
import { useSigner } from "./SignFlow";
import { WalletButton } from "./WalletButton";
import { CostLine } from "./CostLine";
import { FirstRun } from "./FirstRun";
import { CostResetNotes } from "./CostResetNotes";
import { TopUpHint, useBudget } from "./TopUp";
import { BUDGET_WHY, TOPUP_LINE } from "@agent/topup";
import { AGENT_ADDRESS as AGENT } from "@agent/constants";
import { MAX_COST_PCT, STANDARD_COST_PCT } from "@agent/limits";
import { capText, phantomLine, signPreview, worstCaseText } from "@agent/signpreview";
import { short, units, usd } from "@/lib/format";
import type { CoinCheck } from "@/lib/server/dryrun";
import type { Built } from "@/lib/server/grant";

interface Twin { mint: string; symbol: string; decimals: number; reserveUsd: number }
type Country = "US" | "UK" | "CA" | "AU" | "OTHER";

function Inner({ live }: { live?: ReactNode }) {
  const { publicKey } = useWallet();
  const params = useSearchParams();
  const address = publicKey?.toBase58() ?? params.get("wallet");
  const { data, error: loadErr, loading } = usePortfolio(address);
  const { signAndSend, run, status, setStatus, error, canSign, post } = useSigner();
  const budget = useBudget(publicKey?.toBase58() ?? null);
  const [renewed, setRenewed] = useState<string | null>(null);

  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [threshold, setThreshold] = useState(10);
  const [minLoss, setMinLoss] = useState(1);
  // The limit follows what the chosen coins need until the owner types one.
  const [typedCost, setTypedCost] = useState<number | null>(null);
  const [checks, setChecks] = useState<Record<string, CoinCheck | "checking" | { error: string }>>({});
  const [accepted, setAccepted] = useState<string | null>(null);
  const [multiple, setMultiple] = useState(1);
  const [country, setCountry] = useState<Country>("US");
  const [nonUsPack, setNonUsPack] = useState<"wait31" | "twin">("wait31");
  const [twinFor, setTwinFor] = useState<Record<string, Twin | null>>({});
  const [twinList, setTwinList] = useState<Record<string, Twin[]>>({});
  const [done, setDone] = useState<{ signature: string; hash: string | null; at: number } | null>(null);

  const eligible = useMemo(() => data?.rows.filter((r) => r.eligible) ?? [], [data]);
  const chosen = eligible.filter((r) => picked[r.mint]);

  useEffect(() => {
    for (const r of chosen) {
      if (country !== "US" && nonUsPack === "twin" && !twinList[r.mint]) {
        fetch(`/api/twins?mint=${r.mint}`).then((x) => x.json()).then((j) => setTwinList((t) => ({ ...t, [r.mint]: j.twins ?? [] }))).catch(() => setTwinList((t) => ({ ...t, [r.mint]: [] })));
      }
    }
  }, [chosen, country, nonUsPack, twinList]);

  // Another wallet starts from nothing: no coin, cost or yes carries over.
  const shownFor = useRef(address);
  useEffect(() => {
    if (shownFor.current === address) return;
    shownFor.current = address;
    setPicked({}); setChecks({}); setAccepted(null); setTypedCost(null); setTwinFor({}); setDone(null); setRenewed(null);
  }, [address]);

  async function check(mint: string) {
    const wallet = address;
    setChecks((c) => ({ ...c, [mint]: "checking" }));
    const r = await fetch(`/api/coin-check?wallet=${encodeURIComponent(address!)}&mint=${mint}`).then(async (x) => (x.ok ? ((await x.json()) as CoinCheck) : { error: ((await x.json().catch(() => ({}))) as { error?: string }).error ?? "Could not check this coin right now." })).catch(() => ({ error: "Could not reach the server." }));
    if (shownFor.current === wallet) setChecks((c) => ({ ...c, [mint]: r }));
  }
  const checkOf = (mint: string): CoinCheck | null => { const c = checks[mint]; return c && c !== "checking" && "works" in c ? c : null; };
  const checking = chosen.some((r) => checks[r.mint] === "checking");
  const costs = chosen.map((r) => checkOf(r.mint)).filter((c): c is CoinCheck => Boolean(c?.works && c.cost));
  const waits = country !== "US" && nonUsPack === "wait31";
  const topCost = waits ? STANDARD_COST_PCT : MAX_COST_PCT;
  const maxCost = typedCost !== null ? Math.min(typedCost, topCost) : waits ? STANDARD_COST_PCT : Math.max(STANDARD_COST_PCT, ...costs.map((c) => c.cost!.limitPct ?? STANDARD_COST_PCT));
  // A limit above the standard one needs a yes to exactly these coins at exactly this limit.
  const raised = maxCost > STANDARD_COST_PCT;
  const asked = `${address} ${maxCost} ${multiple} ${chosen.map((r) => r.mint).join(" ")}`;
  const mostUsd = (chosen.reduce((s, r) => s + r.valueUsd, 0) * multiple * maxCost) / 100;

  const needsTwin = country !== "US" && nonUsPack === "twin";
  const preview = signPreview(chosen, multiple);
  const ready = chosen.length > 0 && canSign && !checking && maxCost > 0 && maxCost <= MAX_COST_PCT && (!raised || accepted === asked) && (!needsTwin || chosen.every((r) => twinFor[r.mint]));

  async function topUp() {
    if (!budget?.topUp) return;
    const res = await run(async () => {
      const built = await post<Built>("/api/grant", budget.topUp);
      return signAndSend(built.transaction);
    });
    if (res) { setRenewed(res); setStatus(null); window.dispatchEvent(new Event("harvo:signed")); }
  }

  async function grant() {
    const res = await run(async () => {
      const built = await post<Built>("/api/grant", {
        owner: publicKey!.toBase58(),
        coins: chosen.map((r) => ({
          mint: r.mint, symbol: r.symbol, multiple,
          pack: country === "US" ? "same" : nonUsPack,
          twinMint: needsTwin ? twinFor[r.mint]!.mint : undefined,
          twinDecimals: needsTwin ? twinFor[r.mint]!.decimals : undefined,
        })),
        thresholdPct: threshold, minLossUsd: minLoss, maxCostPct: maxCost, country,
      });
      const signature = await signAndSend(built.transaction);
      return { signature, hash: built.hash ?? null, at: Date.now() };
    });
    if (res) { setDone(res); setStatus(null); window.dispatchEvent(new Event("harvo:signed")); }
  }

  if (!address) {
    return (
      <div className="space-y-6">
        <div>
          <p className="mb-4">Connect wallet to make your own. Use the wallet that holds the coins. You will sign one permission in your own wallet.</p>
          <WalletButton />
        </div>
        {live}
        <section className="card">
          <h2 className="text-xl font-bold">What you will sign</h2>
          <p className="mt-2">One transaction with a capped permission on each coin you choose. It lets the Harvo agent move at most that amount of that coin, and only through a sell and buy back that it simulates and checks first. The agent pays the fees. Nothing else in your wallet can be touched.</p>
          <p className="mt-3 font-semibold">Example</p>
          <p className="num text-muted">You hold 1,000 WIF and choose a budget of 1×. The permission is for at most 1,000 WIF. Not a token more, and no other coin.</p>
          <p className="mt-3">You can revoke it in one tap, here or from a link, at any time.</p>
          <p className="mt-4"><Link className="btn btn-quiet" href="/app/dry-run">Try it on any wallet first</Link></p>
        </section>
      </div>
    );
  }
  return (
    <div className="space-y-8">
      {!publicKey ? <div className="card"><p className="mb-3">You are looking at {short(address)} read only. Connect that wallet to sign.</p><WalletButton /></div> : (
        <div className="flex flex-wrap items-center gap-3"><span className="text-muted">Connected</span><WalletButton /></div>
      )}
      {loading ? <p className="text-muted" role="status">Reading your coins from CoinGecko and checking each one. This can take up to 15 seconds.</p> : null}
      {loadErr ? <p className="font-semibold text-[var(--red)]" role="alert">{loadErr}</p> : null}

      {data ? (
        <>
          {budget?.spent.length ? (
            <section className="card" aria-labelledby="topup">
              <h2 id="topup" className="text-2xl font-bold">{TOPUP_LINE}</h2>
              <p className="mt-2">{budget.spent.map((s) => s.symbol).join(", ")} {budget.spent.length === 1 ? "has" : "have"} used the grant&apos;s budget. {BUDGET_WHY} A top up signs a fresh permission for every coin you already watch, with the same rules and a 1× budget, so none is dropped.</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button className="btn" disabled={!canSign || !budget.topUp || !!status} onClick={topUp}>Top up</button>
                {status ? <span role="status" className="text-muted">{status}</span> : null}
              </div>
              {renewed ? <p className="mt-3 text-sm" role="status">Budget renewed. <a href={`https://solscan.io/tx/${renewed}`} target="_blank" rel="noreferrer">See it on Solscan ↗</a> The agent picks it up at its next run.</p> : null}
              <TopUpHint className="mt-3" inSetup watched={budget.watched} />
            </section>
          ) : null}
          <section>
            <h2 className="text-2xl font-bold">1. Choose coins to watch</h2>
            {eligible.length === 0 ? <p className="mt-3 card">No coin in this wallet is below cost and eligible right now.</p> : null}
            <CostResetNotes notes={data.costResets} />
            <ul className="mt-3 space-y-3">
              {eligible.map((r) => (
                <li key={r.mint} className="card-line">
                  <label className="flex cursor-pointer items-center gap-3">
                    <input type="checkbox" className="h-6 w-6" checked={!!picked[r.mint]} onChange={(e) => { setPicked((p) => ({ ...p, [r.mint]: e.target.checked })); if (e.target.checked && !checkOf(r.mint)?.works && checks[r.mint] !== "checking") void check(r.mint); }} />
                    <span className="flex-1"><strong>{r.symbol}</strong> <span className="num text-muted">{units(r.units)} held, down {usd(r.lossUsd)} ({pctText(r.lossPct)})</span></span>
                  </label>
                  {picked[r.mint] ? <CoinCheckLine c={checks[r.mint]} waits={waits} /> : null}
                  {picked[r.mint] && needsTwin ? (
                    <div className="mt-3 pl-9">
                      <label className="text-sm font-semibold" htmlFor={`tw-${r.mint}`}>Buy back a similar coin instead (same CoinGecko category)</label>
                      <select id={`tw-${r.mint}`} value={twinFor[r.mint]?.mint ?? ""} onChange={(e) => setTwinFor((t) => ({ ...t, [r.mint]: twinList[r.mint]?.find((x) => x.mint === e.target.value) ?? null }))}>
                        <option value="">{twinList[r.mint] ? (twinList[r.mint]!.length ? "Choose a coin" : "No similar coin passed the checks") : "Looking…"}</option>
                        {(twinList[r.mint] ?? []).map((t) => <option key={t.mint} value={t.mint}>{t.symbol}, pool {usd(t.reserveUsd, 0)}</option>)}
                      </select>
                      <p className="mt-1 text-sm text-muted">A different coin carries a different risk. That is your choice.</p>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-bold">2. Your rules</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="th" className="font-semibold">Act when a coin is down at least (%)</label><input id="th" type="number" min={1} max={90} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} /></div>
              <div><label htmlFor="ml" className="font-semibold">Minimum loss to book ($)</label><input id="ml" type="number" min={0.5} step={0.5} value={minLoss} onChange={(e) => setMinLoss(Number(e.target.value))} /></div>
              <div><label htmlFor="mc" className="font-semibold">Highest cost of the round trip (%)</label><input id="mc" type="number" min={0.1} max={topCost} step={0.1} value={maxCost} onChange={(e) => setTypedCost(Number(e.target.value))} /><p className="mt-1 text-sm text-muted">{waits ? `The 31-day mode trades twice, once now and once after 31 days, so each trade stays within ${STANDARD_COST_PCT}%.` : `1% suits big coins. Newer coins cost more to swap, so this follows the coins you choose, up to ${MAX_COST_PCT}%.`}</p></div>
              <div><label htmlFor="bm" className="font-semibold">Harvest budget, times your position</label><select id="bm" value={multiple} onChange={(e) => setMultiple(Number(e.target.value))}><option value={1}>1×</option><option value={2}>2×</option><option value={3}>3×</option></select></div>
              <div className="sm:col-span-2">
                <label htmlFor="ct" className="font-semibold">Tax country</label>
                <select id="ct" value={country} onChange={(e) => setCountry(e.target.value as Country)}>
                  <option value="US">United States: sell and buy the same coin back</option>
                  <option value="UK">United Kingdom: buy back after 31 days</option>
                  <option value="CA">Canada: buy back after 31 days</option>
                  <option value="AU">Australia: buy back after 31 days</option>
                  <option value="OTHER">Other: buy back after 31 days</option>
                </select>
                <p className="mt-1 text-sm text-muted">Your choice. Not tax advice. It only picks the default.</p>
                {country !== "US" ? (
                  <fieldset className="mt-3">
                    <legend className="font-semibold">What to do after selling</legend>
                    <label className="mt-1 flex items-center gap-2"><input type="radio" name="pk" checked={nonUsPack === "wait31"} onChange={() => setNonUsPack("wait31")} /> Sell into USDC now, and the agent buys the coin back after 31 days. This needs a second, USDC permission in the same signature.</label>
                    <label className="mt-1 flex items-center gap-2"><input type="radio" name="pk" checked={nonUsPack === "twin"} onChange={() => setNonUsPack("twin")} /> Buy a similar coin right away in the same transaction. It carries different risk.</label>
                  </fieldset>
                ) : null}
              </div>
            </div>
          </section>

          <section className="card" aria-live="polite">
            <h2 className="text-2xl font-bold">3. What you sign</h2>
            {chosen.length === 0 ? <p className="mt-2 text-muted">Choose a coin to see exactly what the permission allows.</p> : (
              <>
                <p className="mt-2">You sign one permission. It lets the agent move at most:</p>
                <ul className="mt-2 space-y-3" aria-label="What you sign" data-testid="sign-preview">
                  {preview.map((r) => (
                    <li key={r.mint} className="rounded-2xl bg-panel p-3">
                      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[8rem_minmax(0,1fr)]">
                        <dt className="text-sm text-muted">Token</dt><dd className="num font-bold">{r.symbol} <a className="text-sm font-normal" href={`https://solscan.io/token/${r.mint}`} target="_blank" rel="noreferrer">{short(r.mint)} ↗</a></dd>
                        <dt className="text-sm text-muted">Cap</dt><dd className="num text-xl font-bold">{capText(r)}</dd>
                      </dl>
                      <p className="mt-2 text-sm text-muted" data-testid="worst-case">{worstCaseText(r.symbol, r.capUnits, r.capUnits > 0 ? r.capUsd / r.capUnits : null)}</p>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-sm"><span className="text-muted">Delegate, the Harvo agent: </span><a className="num break-all" href={`https://solscan.io/account/${AGENT}`} target="_blank" rel="noreferrer">{AGENT}</a></p>
                {country !== "US" && nonUsPack === "wait31" ? <p className="mt-2 text-muted">Plus a permission on your USDC, about the value of what is sold with a small margin. The agent uses it only for the buy back 31 days after each sale.</p> : null}
                <p className="mt-3 text-muted">The agent can use it only to sell and buy back in one transaction that it simulates and checks first. It pays the fees. You can revoke it in one tap at any time. Selling uses up the budget, and buying back does not restore it, so you may need to top up.</p>
                <p className="mt-3 rounded-2xl bg-panel p-3 text-sm" data-testid="phantom-line"><strong>Your wallet may warn you.</strong> {phantomLine(preview)}</p>
              </>
            )}
            {chosen.length && raised ? (
              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-panel p-3" data-testid="accept-cost">
                <input type="checkbox" className="mt-1 h-6 w-6 shrink-0" checked={accepted === asked} onChange={(e) => setAccepted(e.target.checked ? asked : null)} />
                <span>I accept that selling and buying back can cost up to <strong>{maxCost}%</strong> of what is sold. For {multiple > 1 ? `the whole ${multiple}× budget` : "these coins"} that is at most about <strong>{usd(mostUsd)}</strong> at today&apos;s prices, and I would end up with that much less of the coins.</span>
              </label>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button className="btn" disabled={!ready || !!status} onClick={grant}>Sign the permission</button>
              {status ? <span role="status" className="text-muted">{status}</span> : null}
            </div>
            {error ? <p className="mt-3 font-semibold text-[var(--red)]" role="alert">{error}</p> : null}
            {done ? (
              <div className="mt-4 rounded-2xl bg-white p-4" role="status">
                <p className="font-bold">Permission signed.</p>
                <p className="text-sm"><a href={`https://solscan.io/tx/${done.signature}`} target="_blank" rel="noreferrer">See it on Solscan ↗</a></p>
                {done.hash && publicKey ? <FirstRun owner={publicKey.toBase58()} hash={done.hash} signedAt={done.at} /> : null}
              </div>
            ) : null}
          </section>
          <Attribution />
        </>
      ) : null}
    </div>
  );
}

/** Under a chosen coin: whether the agent can harvest it now and what that costs in dollars. */
function CoinCheckLine({ c, waits }: { c: CoinCheck | "checking" | { error: string } | undefined; waits: boolean }) {
  if (!c) return null;
  if (c === "checking") return <p className="mt-3 text-sm text-muted" role="status">Checking that this coin can be sold and bought back, and what it costs. About 10 seconds.</p>;
  if ("error" in c) return <p className="mt-3 text-sm text-[var(--red)]" role="alert">{c.error}</p>;
  if (!c.works) return <div className="mt-3 text-sm" data-testid="coin-cannot"><p><strong>The agent cannot harvest this coin right now.</strong> {c.sentence}</p>{c.cost ? <p className="mt-1 text-muted">It would cost about {usd(c.cost.usd)} to book a loss of {usd(c.cost.lossUsd)}.</p> : null}</div>;
  if (waits && (c.cost?.limitPct ?? 0) > STANDARD_COST_PCT) return <p className="mt-3 text-sm" data-testid="coin-cannot"><strong>The agent cannot harvest this coin in the 31-day mode.</strong> Its pools charge more than {STANDARD_COST_PCT}%, and that mode trades twice.</p>;
  return c.cost ? <CostLine cost={c.cost} className="mt-3 text-sm" /> : null;
}

export function SetupView({ live }: { live?: ReactNode }) {
  return <Suspense fallback={null}><Inner live={live} /></Suspense>;
}
