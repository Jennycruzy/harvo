# Harvo

**Book the loss. Keep the coin.**

Harvo is an AI agent on Solana that books your crypto losses for tax while you sleep. Every 30 minutes it checks what you paid for each coin (from CoinGecko) against today's price. When a coin is down, it sells it and buys it back in **one transaction**: the loss is booked and the coin never leaves your wallet. You sign one capped permission; the agent does the rest and publishes every run.

**What that looks like:** a public wallet holding 1.14 billion Bonk bought higher. Today Harvo's checks would sell about 484 million of it and buy it straight back in one Solana transaction, booking a **$5,024 loss**, with the Bonk still in the wallet (simulated on mainnet, run 98). On 14 December it did this **for real** for a holder who signed once in Phantom: at 19:30 the agent booked the loss on its own ([run 59](https://useharvo.com/app/runs/59), [transaction](https://solscan.io/tx/2hEh34Pr1euBwcSiowvDccDDKuos6ufhUMy9Sz5vYiXQTg6hHnR5FiGeBsUPgQUZHMwY3jDyadseZ5mdvGYZkgF6)).

**Demo video (2:55):** https://youtu.be/S2CvtB20-7U · **Live app:** https://useharvo.com · **Every run:** [/app/runs](https://useharvo.com/app/runs) · **Check it yourself:** [/app/verify](https://useharvo.com/app/verify) · **Try any wallet:** [/app/dry-run](https://useharvo.com/app/dry-run) · **Public record:** [Jennycruzy/harvo-record](https://github.com/Jennycruzy/harvo-record/tree/data) · **Blinks:** [/actions.json](https://useharvo.com/actions.json)

## What it has done so far

| | |
|---|---|
| Runs published since 13 Dec (on a 30-minute timer from run 9) | 106, **0 missed** |
| Runs anchored on Solana with a chained hash | every one |
| Harvests the agent made on its own, on mainnet | **5** across 2 wallets, one of them a real holder who signed in Phantom; the newest at 18:00 UTC on 15 Dec ([run 104](https://useharvo.com/app/runs/104)) |
| Public wallets it watches every run (simulated, read only) | 3: Bonk, PYTH and RAY would book **$13,757** today |
| CoinGecko data behind each decision | 10 endpoints and the WebSocket price stream, each response fingerprinted in the run file |
| Tests | 444 unit tests, 198 browser tests at phone and desktop sizes, mainnet simulation tests |

Live counts are on [/app/runs](https://useharvo.com/app/runs); the full stats block is in [Record so far](#record-so-far).

![Harvo landing page: run 59, a real holder's loss booked by the agent on its own](docs/landing.png)

## 4 clicks for judges

1. [Run 59](https://useharvo.com/app/runs/59): a real holder's harvest, booked by the agent on its own, with the AI's reason and every CoinGecko number behind it.
2. [Its Solscan transaction](https://solscan.io/tx/2hEh34Pr1euBwcSiowvDccDDKuos6ufhUMy9Sz5vYiXQTg6hHnR5FiGeBsUPgQUZHMwY3jDyadseZ5mdvGYZkgF6): the sell and the buy back in one transaction, signed by the agent alone.
3. [Verify](https://useharvo.com/app/verify): press **Check every run**. Your browser recomputes every run's hash and reads every receipt on Solana.
4. [Dry run on sample wallet 1](https://useharvo.com/app/dry-run?wallet=4Pz3xn96MqBtRKi5AzACMK1SdNWETPGu8YZvarrxQYcY): the same rules on a bigger public wallet. Simulated, nothing sent.

## Proof: a real loss booked by the agent on its own

On 14 December 2026 a real holder signed one capped permission in Phantom on an Android phone. At 19:30 the agent harvested on its own, with nobody touching anything. Every step is a mainnet transaction you can open:

| Step | When (UTC) | Proof |
|---|---|---|
| The holder signs one capped permission on the coin `real` (at most 3,860.02), with their settings in a memo | 14 Dec 18:20 | [grant transaction](https://solscan.io/tx/5ahqsHCf8CAQTab1BwhRrYZeVLBWPaFQsjJ3rb92DZwsUwyHZGP2kZMQszMNW74DJgezBqc1TxZ72WcBkFeGFvQX) |
| The agent reads the grant from the chain and checks the signer, the approval and the settings hash | 14 Dec 19:00 | [`owners/6eZV…2GqK.json`](https://github.com/Jennycruzy/harvo-record/blob/data/owners/6eZVgMDo36XBA3uDZXFWUYLEHKYUnLrtL5w48mxk2GqK.json) in the public record |
| Run 59: `real` is 98.8% below the holder's CoinGecko average cost and all 7 simulation checks pass. The agent sells 3,860.02 and buys back 3,840.75 in **one transaction**, books a **$5.53 loss**, costs 0.50%, and pays the fee itself | 14 Dec 19:30 | [harvest transaction](https://solscan.io/tx/2hEh34Pr1euBwcSiowvDccDDKuos6ufhUMy9Sz5vYiXQTg6hHnR5FiGeBsUPgQUZHMwY3jDyadseZ5mdvGYZkgF6) |
| The run is published with the CoinGecko numbers, the check results and the written reason, and its hash is posted on chain | 14 Dec 19:30 | [run file](https://github.com/Jennycruzy/harvo-record/blob/data/runs/2026-12-14/1930.json) · [receipt memo](https://solscan.io/tx/5Fqvmibb6ojLWENsraLsgjRmh4nWCKQZqVx5QGUyDkbeXbSucntRf8PoFuRQLwLYHiqURHti5ZDuiVmAhyxEqpMu) · [run page](https://useharvo.com/app/runs/59) |
| Anyone can re-check the whole record | any time | [verify page](https://useharvo.com/app/verify) or `npm run verify` (below) |

The reason the agent wrote for run 59, from the recorded numbers only:

> The agent checked the price of "real" against its average cost and saw it was 98.8% lower, with a $5.53 loss on the sell amount. It confirmed the pool held $15,883, the swap price was 0.03% from CoinGecko, the round trip cost 0.50%, and all 7 simulation checks passed. Because those conditions were met, it sold "real" at a loss and bought it back in one transaction.

The holder still holds the coin. They signed once; the agent did the rest.

![Run 59: the real harvest, with the AI's reason, the checks and every CoinGecko number behind it](docs/run-detail.png)

## Who it is for

A self-custody Solana holder who pays US tax and holds long-tail coins that fell this year, in the last weeks of December. Their job: book losses before 31 December without giving up the position, and without an evening of selling and rebuying coin by coin.

How many people is that? About 1 in 20 active Solana traders is holding a crypto loss of $100 or more right now. We measured it in two samples of wallets that swapped through Jupiter in one week (253 and 240 wallets, 13 Dec 2026): between 1 in 16 and 1 in 27 had a loss that size. They need this every December, and today they do it by hand, coin by coin.

## Check it yourself, no money, no keys

**In the browser:** open [/app/verify](https://useharvo.com/app/verify) and press **Check every run**, or open [Try it on any wallet](https://useharvo.com/app/dry-run) and press one of the three public sample wallets. Harvo reads the wallet from CoinGecko, picks its biggest harvestable loss and simulates the real transaction on mainnet. The page says **SIMULATED, NOTHING SENT** and lists every check.

**From a clone, three commands** (Node 22, no keys, nothing is sent):

```bash
git clone https://github.com/Jennycruzy/harvo.git && cd harvo && npm ci
npm test                                                  # unit tests
DATA_REPO=Jennycruzy/harvo-record npm run verify          # recomputes every run hash and reads each receipt on chain
```

`npm run dry-run -- <wallet address>` prints the same simulation in your terminal. By default it asks the hosted app, so it works from a fresh clone with no keys. Set `HARVO_URL` to use another copy, or set `CG_API_KEY` and `SOLANA_RPC_URL` to call CoinGecko and Solana directly (wallet profit and loss is an Analyst-plan endpoint).

Expected output of `npm run verify` (the two notes appear because the receipt memos of runs 9 and 10 did not land, so run 11 posted them again; the public Solana endpoint rate-limits, so you may also see a few "Retrying" lines, or set `SOLANA_RPC_URL` to your own endpoint):

```
hash chain: every run links to the one before it and every hash matches
on-chain receipts: every run is anchored (by its own memo, or by a repair memo from a later run)
  note: run 9: its own receipt did not land, so run 11 posted it again. The repair is on chain.
  note: run 10: its own receipt did not land, so run 11 posted it again. The repair is on chain.
```

![A dry run on a public wallet](docs/dry-run.png)

## How it works

1. **Connect and choose.** The app reads your coins and your average cost from CoinGecko and lists the ones below cost.
2. **Sign once.** One transaction holds a capped permission (an SPL token delegate) for each chosen coin, plus a memo with your settings and their hash. The agent reads that memo from the chain at its next run (within 30 minutes), checks that the owner signed it and that the approvals match, and starts watching. No server or token is involved on the web side. The permission is your harvest budget.
3. **The agent checks every 30 minutes.** When a coin is down past your threshold and every check passes, it sells and buys back in one transaction. The agent pays the fees. Why every 30 minutes? A dip can open and close inside one day, so a once-a-day check would miss it. The landing page and the dry run show the current median daily range of WIF, BONK and POPCAT, worked out live from CoinGecko hourly candles, so the figures are not copied here.
4. **Every run is public.** Each run, including the ones where nothing happened, is published with the CoinGecko numbers behind it and a chained on-chain receipt.

The one transaction, in order:

```
compute budget
create the agent's wSOL account and coin account (if missing)
transfer the coin from your account to the agent's account   <- uses your permission, nothing else does
Jupiter token ledger
leg 1: coin -> SOL (agent's accounts)
leg 2: SOL -> the same coin (or a similar coin), delivered straight to your account
close the agent's coin account
memo
```

Before it is sent, the transaction is simulated on mainnet and seven checks must pass: no error; at least 99% comes back, or the share the owner approved; your SOL is unchanged; the agent keeps nothing; the only thing leaving your accounts is the one transfer; nothing else is debited and only expected programs run; the agent pays no more than 0.002 SOL. Each leg has at most 0.5% slippage, so two legs still return at least 99%.

## How CoinGecko API is used

CoinGecko data drives every decision. Each response is fingerprinted (sha256 of the full response), and the run file stores the fingerprint next to the endpoint and the values the agent used. The raw responses are not republished, in line with CoinGecko's data terms.

| Need | Endpoint | Where |
|---|---|---|
| Holdings | `/onchain/wallets/{w}/balances?networks=solana` | portfolio, dry run |
| Average cost | `/onchain/wallets/{w}/pnl?networks=solana` | setup, every run |
| Average cost when PnL is empty | `/onchain/networks/solana/wallets/{w}/trades` | every run (fresh wallets) |
| Price of SOL at the time of a past swap | `/coins/solana/market_chart/range` | every run (when a cost has to be read from the chain) |
| Price, and the price check against the swap quote | `/onchain/simple/networks/solana/token_price/{addresses}` | every run |
| Live pool price | WebSocket `OnchainSimpleTokenPrice` | before each harvest |
| Safety fields (mint and freeze authority, score, honeypot flag) | `/onchain/networks/solana/tokens/{a}/info` | setup, every run |
| Pool depth and the size cap | `/onchain/networks/solana/tokens/{a}/pools` | every run |
| Similar coins | `/onchain/categories/{c}/pools` and token info categories | setup |
| Candidate coins for the demo wallet | `/onchain/pools/megafilter` | demo setup script |
| SOL price | `/simple/price?ids=solana` | every run |

The average cost uses the average-cost method, and the app says so. When wallet PnL has nothing for a coin, Harvo rebuilds the cost from the wallet's trades and its own harvest records. If CoinGecko's trades do not list the buy either (a route through a pool it does not index), Harvo reads the wallet's own swaps from Solana and prices the SOL or stablecoin spent with CoinGecko. The run file says which source it used. If neither explains what the wallet holds, the coin is skipped with `COST_UNKNOWN`. The agent never guesses a cost.

Run files keep only the fields that were used plus the response hashes. Data by CoinGecko appears on every screen that shows their data.

## How Solana is used

- A capped **SPL token permission** (`ApproveChecked`, one per coin) that you sign in your own wallet. Revoke removes it.
- One **atomic transaction** through Jupiter: your coin goes to the agent's account under your permission, is sold and bought back, and the result lands in your account. The agent pays the fee.
- **Account housekeeping** inside the same transaction: the agent's temporary accounts are created and closed.
- **Memo receipts** for the grant, every run (a hash chain), every harvest and every revoke. `npm run verify` and the app's verify page read them back from the chain.
- **Solana Actions (Blinks)** for grant, top up, revoke and a read-only dry run: `/actions.json` and `/api/actions/*`.
- **On-chain reads** every run: the delegate and allowance on each watched token account. If another app replaced the permission, the agent stops for that coin and records `DELEGATE_REPLACED`.
- **Mainnet simulation** with `simulateTransaction` for the dry run, the tests and every pre-send check.

## The agent on its own

- **Schedule.** A systemd timer runs one slot every 30 minutes, and a small listener starts one right after an owner signs, so nobody waits for the next half hour. A watchdog runs every 10 minutes: if the last run is older than 40 minutes it publishes a `MISSED` record and restarts the runner.
- **Every slot is published.** Harvest, skip, failure or missed slot. Each run file is chained: its hash covers the hash of the run before it, and a memo on chain carries the hash.
- **Outcome codes.** Each coin in each run has one: `HARVESTED`, `NOTHING_TO_DO`, `BELOW_MIN_LOSS`, `COST_ABOVE_LIMIT`, `COST_VS_LOSS`, `PRICE_GAP`, `SIZE_CAP`, `SAFETY_CHECK`, `COST_UNKNOWN`, `BUDGET_SPENT`, `DELEGATE_REPLACED`, `REVOKED`, `ALREADY_TODAY`, `TOKEN2022_UNSUPPORTED`, `FAILED_RPC`, `NO_ROUTE`, `NOT_TRADABLE`, `DROPPED`, `MISSED`, `PENDING`, `REBUY_SCHEDULED`, `REBOUGHT`, `REBUY_BLOCKED`, `SIM_FAILED:<check>` and, for runs without a key, `WOULD_HARVEST`. Each has a plain sentence on the run page.
- **Rules decide, the AI explains.** Plain code makes every trade decision. After the decision, a free language model writes a short reason for each coin in each run (and the daily note) from numbered facts taken from the run itself; a checker rejects any text with a number it was not given, and then the template is used and labelled "Written from template". The reason is part of the hashed run file, so it cannot be changed later. Only free models are allowed, and the model never sees anything it could change.
- **What it can never do.** Send a transaction that fails a check, spend more than the grant, act on an account whose permission it does not hold, touch your SOL, send anything but a harvest, a buy back, a memo or its own account housekeeping, harvest the same coin twice in a UTC day, or act on a coin that fails the safety check.

## The cost limit

Every permission starts with a cost limit of 1%. Pools for newer coins charge more than that, so the setup page simulates the round trip first and shows its cost in dollars next to the loss it books. An owner can approve a higher limit, up to 6%, and that number is part of what they sign. The price gap, the slippage and the least that must come back all follow from it. Above 1% the agent acts only when the loss is at least 10 times the most the round trip can cost.

## Share a harvest

Every harvest that landed, booked a loss and left the coin in the wallet has its own card at `/h/<run>`, drawn as a torn ticket: the loss comes off, the coin stays. The page and its 1200 by 630 picture are made from the run file, so the figures are the recorded ones. A card names no wallet, and one from the demo wallet says so.

## Buyback and burn of $HARVO

Once the coin's fee split is set on pump.fun, half of the creator fees go to buying $HARVO and burning it. `agent/buyback.ts` does this with a wallet of its own, apart from the agent's, that holds nothing else. It sends nothing until that wallet is named in `agent/constants.ts` and `BUYBACK_LIVE=1` is set.

- It buys an exact number of coins from the coin's own pool and burns all of them in the same transaction.
- A run spends at most 0.5 SOL, and less when the buy could cost over 2.5% against the pool price. It does not buy when the price is more than 5% above CoinGecko's.
- Every transaction is simulated first: the supply must fall by exactly the coins bought and the wallet may pay no more than planned.
- When the coin has a fee split on pump.fun, a run pays the split out first. That instruction is open to anyone and can only send to the wallets written in the split. A split that does not give the buyback wallet its half makes the run fail.

The wallet keeps 0.02 SOL for network fees and buys once it holds 0.07 SOL. What each run did is published with the run record, so a buyback that stopped looking can be seen.

`/burns` lists every burn, read from Solana. Only burns signed by the buyback wallet, and the two signed by hand before it, are counted.

## Rule packs and country choice

The 31-day pack trades twice, so its cost limit stays at 1% whatever the permission says.

Your own settings, never advice. The country picker only sets the default.

- **Same coin back.** Sell, buy the same coin back, one transaction. Default for the United States.
- **Similar coin.** Buy back a different coin from the same CoinGecko category (deep pool, passes the safety check). It carries a different risk.
- **Sell now, buy back after 31 days.** Sells into USDC now. The agent buys the coin back 31 days later with a separate USDC permission that you sign in the same step. Default for the UK, Canada, Australia and other countries.

## Record so far

<!-- stats:start -->
From `npm run stats`, on 15 Dec 2026 (19:08 UTC), read from the published run files:

| | |
|---|---|
| Slots run | 106 |
| Harvests | 5 harvests that booked a loss, plus 1 setup-day test (no loss booked) |
| Receipts | 106 of 106 runs anchored on chain (by their own memo or a repair memo from a later run) |
| Missed slots | 0 |
| Loss booked | $5.77 |

The live count is on [/app/runs](https://useharvo.com/app/runs).
<!-- stats:end -->

Also in the record, as they happened:

- Run 1 (13 Dec) was a hand-started test harvest of 4.43 WIF on our demo wallet, labelled "test harvest, no loss booked": [transaction](https://solscan.io/tx/51zbaQyHhvRdfYNXy7XUeLLdQ44C4NpYsejyQvV7NiyZsWFX5F1KF7c5TSPJJL9cDLAzmS6FKBLjBd5rBF9Wvtz).
- Run 58 (19:00) sent the same harvest, but the network never included it ([signature](https://solscan.io/tx/4auovhyA1mrXQkJZ3T6D81XGfnHfRpZEmzi5BRFZ8WAqg4QAQQga9xvdEfCYx1PEU5UVMR8exX3hwoWcurtBJESX) not found). Nothing moved. The agent now re-sends a signed harvest every two seconds until it lands, and run 59 landed.


![Every run, with the last day of checks and the harvest in orange](docs/runs.png)

The numbers grow every 30 minutes. Run `npm run stats -- --dir <clone of the data branch of Jennycruzy/harvo-record>` for the current ones, or add `--write-readme` to rewrite the block above.

## Run it yourself

Requirements: Node 22.

```bash
npm ci
cp .env.example .env     # then fill in the keys; .env is never committed
npm test                 # unit tests (no keys)
npm run test:sim         # mainnet simulation tests (read only, needs CG_API_KEY and SOLANA_RPC_URL)
npm run lint             # type checks for the agent and the app
```

The agent (on the machine that holds its key):

```bash
HARVO_ENV=.env DATA_DIR=<clone of the data branch of Jennycruzy/harvo-record> npm run agent:run          # simulates only
HARVO_LIVE=1 HARVO_ENV=.env DATA_DIR=<clone> npm run agent:run                # live: needs AGENT_KEYPAIR_PATH
sudo deploy/install.sh <app dir> <env file> <user> --start                    # timers: run, watchdog, health
```

`HARVO_LIVE=1` is the only switch that lets the agent send anything. Without it every run is a simulation and says so.

The app:

```bash
cd web
npx next build
DATA_DIR=<clone of the data branch of Jennycruzy/harvo-record> CG_API_KEY=... SOLANA_RPC_URL=... npx next start -H 127.0.0.1 -p 3100
npx playwright test      # uses Chrome; needs the app running on port 3100
```

Environment variables are listed in `.env.example`. Keys stay on the server: the front end only calls this app's own API routes.

The sample wallets are found and their saved dry runs written by `npm run find-samples`. `npm run find-samples -- --refresh-cache` simulates the saved sample wallets again; with `OPENROUTER_API_KEY` in the environment (or in the `.env` file named by `HARVO_ENV`) a free model writes each reason, otherwise a fixed template does. The key is read from the environment and never written to a file.

Scripts for the demo wallet are in `scripts/live/`. Each one simulates by default and sends only with `--send`.

## Limits and safety

- You give the agent a capped permission on chosen coins. It can move at most that cap. It uses it only through a one-step sell and buy back that it simulates and checks before sending. If the agent's key were stolen, up to the cap could be moved. That is why the cap is small and you can revoke in one tap.
- A token account holds one permission. If another app asks for one on the same coin, ours is replaced and the agent stops for that coin.
- In the US the wash-sale rule does not cover crypto today, so buying the same coin back is not blocked by it. A tax adviser may still ask whether a trade had a purpose besides the tax, and a proposed US bill would bring crypto under the rule. In the UK, Canada and Australia same-coin buy back does not book the loss, so choose the 31-day pack there. This is not tax advice.
- The round trip resets your cost basis with near-zero net volume. The buy back asks Jupiter to avoid the venues the sell used. When Jupiter has no other route at about the same price, it uses the same venue and the run file records `sameVenue: true`; run 59 sold and bought back on Raydium. Each trade is capped at 0.5% of pool liquidity.
- One harvest per grant, by design: selling uses the budget, and the harvest resets the coin's cost, so there is nothing left to harvest on it until it falls again. Top up in one tap when it does.
- The limit is enforced on chain by the SPL token program (the capped permission), by the seven checks on every simulation before sending, and by the public record.
- Average cost, not lots. There is no tax form; the CSV export lists realised losses for your records.
- The live agent runs for every wallet that granted it. The public record holds our demo wallet and a real holder's wallet.
- Wallets show any permission to move a coin later as a warning, and Phantom shows it in red. That is what the grant is: one coin, one cap, one agent address, revocable at any time. Phantom adds its own safety checks (Lighthouse) to transactions it signs; Harvo accepts those.
- Solana only. Token-2022 coins with transfer fees or hooks are skipped.
- Not tax advice. Rules differ by country and may change.

## Tech stack and layout

TypeScript on Node 22. `agent/` is the agent (decide, checks, build, CoinGecko client, record, hash chain, runner, watchdog). `web/` is Next.js (App Router) with Tailwind. `scripts/` holds verify, stats, dry run and the demo wallet steps. `deploy/` holds the systemd units. `tests/` holds the unit tests and `tests/sim/` the mainnet simulations. Solana: `@solana/web3.js`, `@solana/spl-token`, Jupiter swap API. Tests: vitest and Playwright. Licence: MIT. Built during the hackathon (December 2026).

Data by [CoinGecko](https://www.coingecko.com).
