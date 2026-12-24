import { count } from "./plural.js";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { AGENT_ADDRESS, USDC_MINT } from "./constants.js";
import { CgClient, topPool, parseTokenInfo, type BalancesResponse, type PnlResponse } from "./cg.js";
import { screen, sentenceFor, utcDate, type CgInputs } from "./decide.js";
import { ata } from "./build.js";
import { prepareHarvest, prepareRebuy, type HarvestAttempt } from "./harvest.js";
import { readTokenAccount, withChainAuthorities } from "./onchain.js";
import { type ScanResult } from "./grants.js";
import { loadOwners, type OwnerFile } from "./owners.js";
import { chainTrades } from "./chaincost.js";
import { resetLookup, resetText, type ResetLookup } from "./costreset.js";
import { sigsToCheck } from "./landed.js";
import { averageCost, parseTrades, type Trade } from "./cost.js";
import { costLimitFor } from "./limits.js";
import { nearSlot } from "./nextcheck.js";
import { harvestedOn, harvestEvents, readAllRuns, noteDue, pendingRebuy, runsOfDay, recordRun, runsNeedingRepair, shortError, type MemoRepair, spentUnderGrant, type CoinRecord, type OwnerRecord, type RunFile } from "./record.js";
import { sendChecked, sendMemo, signatureStatus } from "./send.js";
import { streamPrice } from "./stream.js";
import { buildFacts, type Note } from "./note.js";
import type { Watched } from "./watch.js";
import { templateReason, type Reason } from "./reason.js";
import type { CoinSetting, OutcomeCode } from "./types.js";

export interface RunOptions {
  /** Directory that holds runs/ and owners/. */
  root: string;
  ownersDir: string;
  connection: Connection;
  cg: CgClient;
  /** Agent key. Without it the run only simulates. */
  agent: Keypair | null;
  version: string;
  now?: Date;
  priorityMicroLamports?: number;
  /** Public address the agent key must match. Defaults to the published agent address. */
  agentAddress?: string;
  streamPrice?: (mint: string) => Promise<{ priceUsd: number } | null>;
  /** Turns the numbered facts of the last 24 hours into the daily note. */
  /** Reads new grants from the chain into owners/. */
  scan?: () => Promise<ScanResult>;
  /** Writes the plain-English reason for a coin's outcome. Defaults to the template. It never changes the outcome. */
  explain?: (c: CoinRecord) => Promise<Reason>;
  writeNote?: (facts: ReturnType<typeof buildFacts>) => Promise<Note>;
  /** Dry-runs the public sample wallets. Read only; its result goes under `watched` and nowhere else. */
  watch?: () => Promise<Watched>;
  /** Test hooks. */
  prepare?: typeof prepareHarvest;
  prepareRebuy?: typeof prepareRebuy;
  readAccount?: typeof readTokenAccount;
  send?: typeof sendChecked;
  memo?: typeof sendMemo;
  /** Is this signature confirmed on chain? Test hook. */
  onChain?: (sig: string) => Promise<boolean>;
}

const failed = (code: OutcomeCode, coin: CoinSetting, extra: Partial<CoinRecord> = {}): CoinRecord => ({
  mint: coin.mint,
  symbol: coin.symbol,
  code,
  sentence: sentenceFor(code),
  numbers: {},
  cg: [],
  ...extra,
});

/** One slot: check every granted coin, harvest what passes, publish the record whatever happened. */
export async function runSlot(o: RunOptions): Promise<RunFile> {
  const started = Date.now();
  const now = o.now ?? new Date();
  const day = utcDate(now);
  const prepare = o.prepare ?? prepareHarvest;
  const readAccount = o.readAccount ?? readTokenAccount;
  const live = o.agent !== null;
  const agentAddress = o.agentAddress ?? AGENT_ADDRESS;
  if (o.agent && o.agent.publicKey.toBase58() !== agentAddress) throw new Error("agent key does not match the published agent address");

  const tradeCache = new Map<string, Promise<{ trades: Trade[]; refs: CoinRecord["cg"] }>>();
  function tradesFor(owner: string, refsOut: CoinRecord["cg"]): Promise<Trade[]> {
    let p = tradeCache.get(owner);
    if (!p) {
      p = (async () => {
        const trades: Trade[] = [];
        const refs: CoinRecord["cg"] = [];
        for (let page = 1; page <= 5; page++) {
          const r = await o.cg.walletTrades(owner, page);
          const rows = parseTrades(r.json);
          refs.push(r.ref);
          trades.push(...rows);
          if ((r.json.data?.length ?? 0) < 20) break;
        }
        return { trades, refs };
      })();
      tradeCache.set(owner, p);
    }
    return p.then((x) => {
      refsOut.push(...x.refs);
      return x.trades;
    });
  }

  const alerts: string[] = [];
  const owners: OwnerRecord[] = [];
  let ownerFiles: OwnerFile[] = [];
  let signed = false;
  if (o.scan) {
    try {
      const r = await o.scan();
      signed = r.found.length > 0 && !nearSlot(now);
      if (r.found.length) alerts.push(`new permission read from the chain for ${count(r.found.length, "wallet")}`);
    } catch (e) {
      alerts.push(`grant scan failed: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  try {
    ownerFiles = loadOwners(o.ownersDir);
  } catch (e) {
    alerts.push(`owner files rejected: ${(e as Error).message}`);
  }

  if (live) {
    const lamports = await o.connection.getBalance(o.agent!.publicKey).catch(() => null);
    if (lamports !== null && lamports < 10_000_000) alerts.push(`agent balance low: ${lamports} lamports`);
  }

  // Harvests that landed on chain change the cost of the coins that are left. One that was only sent counts when the chain shows it.
  const priorRuns = readAllRuns(o.root);
  const landedPending = new Set<string>();
  const pendingSigs = sigsToCheck(priorRuns);
  if (pendingSigs.length) {
    try {
      const st = await o.connection.getSignatureStatuses(pendingSigs, { searchTransactionHistory: true });
      pendingSigs.forEach((sig, i) => {
        const v = st.value[i];
        if (v && !v.err) landedPending.add(sig);
      });
    } catch {
      /* unanswered: those harvests do not count this time */
    }
  }
  const resetsFor = (owner: string): ResetLookup => resetLookup(priorRuns, owner, landedPending);

  let solUsd = 0;
  let solRef = null as CoinRecord["cg"][number] | null;
  try {
    const s = await o.cg.solUsd();
    solUsd = s.json.solana.usd;
    solRef = s.ref;
  } catch (e) {
    alerts.push(`SOL price unavailable: ${(e as Error).message}`);
  }

  for (const of of ownerFiles) {
    const rec: OwnerRecord = { owner: of.settings.owner, settingsHash: of.hash, coins: [] };
    owners.push(rec);
    let pnl: PnlResponse | null = null;
    let pnlRef: CoinRecord["cg"][number] | null = null;
    try {
      const r = await o.cg.walletPnl(of.settings.owner);
      pnl = r.json;
      pnlRef = r.ref;
    } catch (e) {
      alerts.push(`wallet PnL unavailable for ${of.settings.owner}: ${(e as Error).message}`);
    }
    let prices: Record<string, string | null> = {};
    let priceRef: CoinRecord["cg"][number] | null = null;
    try {
      const mints = [...new Set(of.settings.coins.flatMap((c) => [c.mint, ...(c.twinMint ? [c.twinMint] : [])]))];
      const p = await o.cg.tokenPrices(mints);
      prices = p.json.data.attributes.token_prices;
      priceRef = p.ref;
    } catch (e) {
      alerts.push(`prices unavailable: ${(e as Error).message}`);
    }

    for (const coin of of.settings.coins) {
      const refs = [pnlRef, priceRef, solRef].filter((x): x is NonNullable<typeof x> => x !== null);
      let record: CoinRecord;
      try {
        record = await oneCoin({ coin, of, pnl, prices, solUsd, refs });
      } catch (e) {
        record = failed("FAILED_RPC", coin, { cg: refs, numbers: { error: (e as Error).message.slice(0, 160) } });
      }
      // The outcome is final here. The reason only describes it.
      try {
        record = { ...record, reason: await (o.explain ?? (async (c) => templateReason(c)))(record) };
      } catch {
        record = { ...record, reason: templateReason(record) };
      }
      rec.coins.push(record);
    }
  }

  async function oneCoin(a: { coin: CoinSetting; of: OwnerFile; pnl: PnlResponse | null; prices: Record<string, string | null>; solUsd: number; refs: CoinRecord["cg"] }): Promise<CoinRecord> {
    const { coin, of: ownerFile } = a;
    const owner = ownerFile.settings.owner;
    const onchain = await readAccount(o.connection, coin.ata);

    let info = null;
    let infoRef = null;
    let authorityFromChain = false;
    let reserve: number | null = null;
    let poolRef = null;
    try {
      const i = await o.cg.tokenInfo(coin.mint);
      const known = await withChainAuthorities(o.connection, coin.mint, parseTokenInfo(i.json));
      info = known.info;
      authorityFromChain = known.fromChain;
      infoRef = i.ref;
      const p = await o.cg.tokenPools(coin.mint);
      reserve = topPool(p.json)?.reserveUsd ?? null;
      poolRef = p.ref;
    } catch {
      /* a missing token check fails closed in screen() */
    }
    // Each reference keeps the exact values this coin used from that response, next to the fingerprint of the whole response.
    const used = (r: CoinRecord["cg"][number]): CoinRecord["cg"][number] => {
      if (r.endpoint.endsWith("/pnl")) return { ...r, fields: { ...r.fields, [`${coin.symbol} average_buy_price_usd`]: a.pnl?.data.attributes.token_stats.find((t) => t.address === coin.mint)?.average_buy_price_usd ?? null } };
      if (r.endpoint.includes("token_price")) return { ...r, fields: { [`${coin.symbol} price_usd`]: a.prices[coin.mint] ?? null } };
      return r;
    };
    const cgRefs: CoinRecord["cg"] = [...a.refs.map(used), ...[infoRef, poolRef].filter((x): x is NonNullable<typeof x> => x !== null)];

    const stat = a.pnl?.data.attributes.token_stats.find((t) => t.address === coin.mint);
    let avg = stat?.average_buy_price_usd != null ? Number(stat.average_buy_price_usd) : null;
    let costSource: string | null = avg !== null ? "CoinGecko wallet PnL" : null;
    const costRefs: CoinRecord["cg"] = [];
    if (avg === null) {
      // PnL has nothing for this coin (often a fresh wallet): rebuild the average cost from the wallet's trades and our own harvest records.
      try {
        const trades = await tradesFor(owner, costRefs);
        const result = averageCost(coin.mint, trades, harvestEvents(o.root, owner, coin.mint, coin.decimals, landedPending), Number(onchain.balance) / 10 ** coin.decimals);
        if (result) {
          avg = result.avgCostUsd;
          costSource = "CoinGecko wallet trades + Harvo records";
        }
      } catch {
        /* no trades available: try the chain */
      }
      if (avg === null) {
        // Third source: the wallet's own swaps of this coin read from the chain, priced by CoinGecko.
        try {
          const trades = await chainTrades(o.connection, o.cg, owner, coin.ata, coin.mint, costRefs);
          const result = averageCost(coin.mint, trades, harvestEvents(o.root, owner, coin.mint, coin.decimals, landedPending), Number(onchain.balance) / 10 ** coin.decimals);
          if (result) {
            avg = result.avgCostUsd;
            costSource = "Solana transactions, priced by CoinGecko";
          }
        } catch {
          /* still unknown: COST_UNKNOWN below */
        }
      }
    }
    // CoinGecko's average does not know the agent's own sale and buy back. After one landed, the cost is the reset one.
    const reset = resetsFor(owner)(coin.mint, coin.decimals, avg);
    if (reset) {
      if (costSource === "CoinGecko wallet PnL" || avg === null) avg = reset.avgCostUsd;
      costSource = resetText(reset);
    }
    cgRefs.push(...costRefs);
    const priceRaw = a.prices[coin.mint];
    const cgIn: CgInputs = { avgCostUsd: avg, priceUsd: priceRaw != null ? Number(priceRaw) : null, info, poolReserveUsd: reserve };

    if (coin.pack === "wait31") {
      const pend = pendingRebuy(o.root, owner, coin.mint);
      if (pend) {
        const meta = { mint: coin.mint, symbol: coin.symbol, cg: cgRefs };
        const due = Date.parse(pend.dueAt) <= now.getTime();
        const nums = { rebuyDueAt: pend.dueAt, rebuyUsdcRaw: pend.usdcRaw.toString(), rebuyOf: pend.sellTx };
        if (!due) return { ...meta, code: "REBUY_SCHEDULED", sentence: sentenceFor("REBUY_SCHEDULED"), numbers: nums };
        const usdcAta = ata(new PublicKey(USDC_MINT), new PublicKey(owner), TOKEN_PROGRAM_ID).toBase58();
        const allowance = await readAccount(o.connection, usdcAta);
        if (allowance.delegate !== agentAddress || allowance.delegatedAmount < pend.usdcRaw || allowance.balance < pend.usdcRaw || !(cgIn.priceUsd! > 0) || reserve === null) {
          return { ...meta, code: "REBUY_BLOCKED", sentence: "The buy back is due, but the USDC permission or balance is not there, so nothing was sent.", numbers: nums };
        }
        const att = await (o.prepareRebuy ?? prepareRebuy)({ connection: o.connection, owner, coin, settings: ownerFile.settings, usdcRaw: pend.usdcRaw, priceUsd: cgIn.priceUsd!, poolReserveUsd: reserve, withApprove: false, memo: `harvo rebuy ${coin.symbol}` });
        if (!att.ok) return { ...meta, code: att.code, sentence: sentenceFor(att.code, costLimitFor(ownerFile.settings.maxCostPct, coin.pack)), ...att.partial, numbers: nums };
        if (!live) return { ...meta, code: "WOULD_HARVEST", sentence: sentenceFor("WOULD_HARVEST"), ...att.partial, numbers: nums };
        const sent = await (o.send ?? sendChecked)(o.connection, o.agent!, att.build.tx);
        const code: OutcomeCode = sent.status === "CONFIRMED" ? "REBOUGHT" : "PENDING";
        return { ...meta, code, sentence: sentenceFor(code), ...att.partial, numbers: nums, tx: { signature: sent.signature, status: sent.status } };
      }
    }

    const s = screen({
      settings: ownerFile.settings,
      coin,
      agent: agentAddress,
      onchain,
      cg: cgIn,
      harvestedToday: harvestedOn(o.root, owner, coin.mint, day),
      spentRaw: spentUnderGrant(o.root, owner, coin.mint, ownerFile.hash),
    });
    const withSource = { ...s.numbers, ...(costSource ? { costSource } : {}), ...(authorityFromChain ? { authoritySource: "Solana mint account" } : {}) };
    if (!s.proceed) return { mint: coin.mint, symbol: coin.symbol, code: s.code, sentence: s.sentence, numbers: withSource, cg: cgRefs };

    const twinRaw = coin.twinMint ? a.prices[coin.twinMint] : null;
    const attempt: HarvestAttempt = await prepare({
      connection: o.connection,
      owner,
      coin,
      settings: ownerFile.settings,
      amountRaw: s.amountRaw,
      priceUsd: cgIn.priceUsd!,
      twinPriceUsd: twinRaw != null ? Number(twinRaw) : null,
      solUsd: a.solUsd,
      lossUsd: s.numbers.lossUsd,
      poolReserveUsd: reserve!,
      withApprove: false,
      memo: `harvo harvest ${coin.symbol}`,
      priorityMicroLamports: o.priorityMicroLamports,
      streamPrice: o.streamPrice ?? (process.env.CG_API_KEY ? (m) => streamPrice(process.env.CG_API_KEY!, m) : undefined),
    });
    const base = { mint: coin.mint, symbol: coin.symbol, numbers: withSource, cg: cgRefs };
    if (!attempt.ok) return { ...base, code: attempt.code, sentence: sentenceFor(attempt.code, costLimitFor(ownerFile.settings.maxCostPct, coin.pack)), ...attempt.partial, numbers: { ...withSource, ...(attempt.partial.numbers ?? {}) } };

    if (!live) {
      // Simulation only: report what would have happened, without a transaction signature.
      return { ...base, code: "WOULD_HARVEST", sentence: sentenceFor("WOULD_HARVEST"), ...attempt.partial };
    }

    const beforeBal = onchain.balance.toString();
    const usdcDelta = BigInt(attempt.partial.after?.ownerDestUnits ?? "0") - BigInt(attempt.partial.before?.ownerDestUnits ?? "0");
    const sent = await (o.send ?? sendChecked)(o.connection, o.agent!, attempt.build.tx);
    const code: OutcomeCode = sent.status === "CONFIRMED" ? "HARVESTED" : "PENDING";
    const after = await readAccount(o.connection, coin.ata);
    return {
      ...base,
      code,
      sentence: sentenceFor(code),
      ...attempt.partial,
      tx: { signature: sent.signature, status: sent.status },
      numbers: coin.pack === "wait31" ? { ...withSource, ...attempt.partial.numbers, rebuyUsdcRaw: usdcDelta.toString(), rebuyDueAt: new Date(now.getTime() + 31 * 86_400_000).toISOString() } : withSource,
      before: { ...attempt.partial.before, ownerUnits: beforeBal },
      after: { ...attempt.partial.after, ownerUnits: after.balance.toString() },
    };
  }

  let watched: Watched | undefined;
  // A run started by a new permission is there to answer that owner, so it skips the sample wallets.
  if (o.watch && !signed) {
    try {
      watched = await o.watch();
    } catch {
      alerts.push("sample wallets could not be watched");
    }
  }
  let note: Note | undefined;
  if (o.writeNote && noteDue(o.root, now)) {
    try {
      note = await o.writeNote(buildFacts(runsOfDay(o.root, now)));
    } catch {
      alerts.push("daily note could not be written");
    }
  }
  // Earlier runs whose receipt never landed get their memo posted again, recorded in this run.
  let memoRepairs: MemoRepair[] = [];
  const memoRepairErrors: Array<{ n: number; error: string }> = [];
  if (live) {
    try {
      const onChain = o.onChain ?? (async (sig: string) => (await signatureStatus(o.connection, sig)) === "CONFIRMED");
      for (const r of await runsNeedingRepair(o.root, onChain)) {
        try {
          const sig = await (o.memo ?? sendMemo)(o.connection, o.agent!, `harvo run ${r.n} ${r.hash}`);
          memoRepairs.push({ n: r.n, hash: r.hash, sig });
        } catch (e) {
          // tried again next run, but say why this time
          memoRepairErrors.push({ n: r.n, error: shortError(e) });
          console.error(`run ${r.n}: repair memo failed: ${shortError(e)}`);
        }
      }
    } catch (e) {
      memoRepairs = [];
      console.error(`receipt repair check failed: ${shortError(e)}`);
    }
  }
  const body = { slot: now.toISOString(), version: o.version, mode: live ? ("live" as const) : ("simulate" as const), ...(signed ? { trigger: "signed" as const } : {}), owners, durationMs: Date.now() - started, ...(alerts.length ? { alerts } : {}), ...(note ? { note } : {}), ...(watched ? { watched } : {}), ...(memoRepairs.length ? { memoRepairs } : {}), ...(memoRepairErrors.length ? { memoRepairErrors } : {}) };
  const memo = live ? (text: string) => (o.memo ?? sendMemo)(o.connection, o.agent!, text) : undefined;
  return recordRun(o.root, body, memo);
}
