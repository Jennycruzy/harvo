import { expect, test, type Page } from "@playwright/test";
import { PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";

/** A public wallet with coins below cost, connected through a stand-in wallet that approves without signing. Nothing reaches the chain. */
const OWNER = "4HrjDQGJdToLY62jYnqRrejEEyLZxUUrLjUsFA9ZLczf";
const MINT = "98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump";
const SIG = "5".repeat(87);

// An empty, unsigned transaction paid by the stand-in wallet.
const TX = Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(OWNER), recentBlockhash: "11111111111111111111111111111111", instructions: [] }).compileToV0Message()).serialize()).toString("base64");

const row = { mint: MINT, symbol: "PAID", name: "PAID", decimals: 6, units: 1000, balanceRaw: "1000000000", ata: "", tokenProgram: "", priceUsd: 0.5, valueUsd: 500, avgCostUsd: 10, lossUsd: 9500, lossPct: 95, costReset: null, eligible: true, reason: null, note: null, poolReserveUsd: 200000 };
const portfolio = { wallet: OWNER, costResets: [], rows: [row], belowCostCount: 1, belowCostAll: 1, totalLossUsd: 9500, refs: [] };
const cost = { pct: 3.64, usd: 18.2, worstPct: 4.6, limitPct: 5, soldUsd: 500, lossUsd: 9500 };

async function connect(page: Page) {
  await page.addInitScript(({ address, bytes }) => {
    const account = { address, publicKey: new Uint8Array(bytes), chains: ["solana:mainnet"], features: ["solana:signTransaction"] };
    // Like a real wallet: no account until the visitor approves the connection.
    let accounts: unknown[] = [];
    const wallet = {
      version: "1.0.0", name: "Phantom", icon: "data:image/svg+xml;base64,PHN2Zy8+", chains: ["solana:mainnet"], get accounts() { return accounts; },
      features: {
        "standard:connect": { version: "1.0.0", connect: async () => { await new Promise((r) => setTimeout(r, 150)); accounts = [account]; return { accounts }; } },
        "standard:disconnect": { version: "1.0.0", disconnect: async () => {} },
        "standard:events": { version: "1.0.0", on: () => () => {} },
        "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0], signTransaction: async (x: { transaction: Uint8Array }) => [{ signedTransaction: x.transaction }] },
      },
    };
    const register = (api: { register: (w: unknown) => void }) => api.register(wallet);
    window.addEventListener("wallet-standard:app-ready", (e) => register((e as CustomEvent).detail));
    window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
  }, { address: OWNER, bytes: [...new PublicKey(OWNER).toBytes()] });
  await page.route("**/api/portfolio?*", (r) => r.fulfill({ json: portfolio }));
  await page.route("**/api/budget?*", (r) => r.fulfill({ json: { spent: [], topUp: null, watched: [] } }));
  await page.goto("/app/setup");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByRole("button", { name: "Phantom", exact: true }).click();
  await expect(page.getByLabel(/PAID/)).toBeVisible();
}

test("a newer coin: the cost in dollars comes first, a yes is needed, and the agent's answer shows after signing", async ({ page }) => {
  let sentLimit = 0;
  await page.route("**/api/coin-check?*", (r) => r.fulfill({ json: { symbol: "PAID", mint: MINT, works: true, sentence: "", cost } }));
  await page.route("**/api/grant", async (r) => { sentLimit = r.request().postDataJSON().maxCostPct; await r.fulfill({ json: { transaction: TX, hash: "a".repeat(64), maxMoves: [] } }); });
  await page.route("**/api/send", (r) => r.fulfill({ json: { signature: SIG } }));
  let asks = 0;
  await page.route("**/api/first-run?*", (r) => r.fulfill({ json: ++asks < 2 ? { run: null } : { run: 600, coins: [{ mint: MINT, symbol: "PAID", code: "HARVESTED", sentence: "Sold the coin at a loss and bought it back in one transaction.", lossUsd: 9500, costUsd: 18.2, tx: SIG }] } }));
  await connect(page);
  await page.getByLabel(/PAID/).check();
  await expect(page.getByTestId("cost-line")).toContainText("Costs about $18.20 (3.64%");
  await expect(page.getByTestId("cost-line")).toContainText("$9,500.00");
  const sign = page.getByRole("button", { name: "Sign the permission" });
  await expect(sign).toBeDisabled();
  await expect(page.getByTestId("accept-cost")).toContainText("up to 5%");
  await expect(page.getByTestId("accept-cost")).toContainText("$25.00");
  await page.getByTestId("accept-cost").getByRole("checkbox").check();
  await expect(sign).toBeEnabled();
  // A yes is for this limit only.
  await page.getByLabel("Highest cost of the round trip (%)").fill("6");
  await expect(sign).toBeDisabled();
  await page.getByLabel("Highest cost of the round trip (%)").fill("5");
  await expect(sign).toBeEnabled();
  await sign.click();
  await expect(page.getByTestId("first-run")).toContainText("The agent is checking your coins now");
  await expect(page.getByTestId("first-run")).toContainText("Loss booked: $9,500.00. Cost: about $18.20.", { timeout: 30_000 });
  expect(sentLimit).toBe(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("a big coin needs no extra yes, and a coin that cannot be harvested says why", async ({ page }) => {
  let works = false;
  await page.route("**/api/coin-check?*", (r) => r.fulfill({ json: works ? { symbol: "PAID", mint: MINT, works, sentence: "", cost: { ...cost, pct: 0.3, usd: 1.5, limitPct: 1 } } : { symbol: "PAID", mint: MINT, works, sentence: "Jupiter, the swap service the agent uses, does not trade this coin, so it cannot be sold and bought back.", cost: null } }));
  await connect(page);
  await page.getByLabel(/PAID/).check();
  await expect(page.getByTestId("coin-cannot")).toContainText("cannot harvest this coin right now");
  await expect(page.getByTestId("coin-cannot")).toContainText("does not trade this coin");
  works = true;
  await page.getByLabel(/PAID/).uncheck();
  await page.getByLabel(/PAID/).check();
  await expect(page.getByTestId("cost-line")).toContainText("Costs about $1.50");
  await expect(page.getByTestId("accept-cost")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign the permission" })).toBeEnabled();
});

test("the server refuses a limit above the highest one, and a link cannot raise it at all", async ({ request }) => {
  const r = await request.post("/api/grant", { data: { owner: OWNER, coins: [{ mint: MINT, symbol: "PAID", multiple: 1 }], thresholdPct: 10, minLossUsd: 1, maxCostPct: 6.5, country: "US" } });
  expect(r.ok()).toBe(false);
  expect(await r.text()).toContain("at most 6%");
  const link = await request.post(`/api/actions/grant?coins=${MINT}&maxCost=5`, { data: { account: OWNER } });
  expect(await link.text()).toContain("at most 1%");
});

test("the runs list shows the newest entries with a button for the rest", async ({ page }) => {
  await page.goto("/app/runs");
  const more = page.getByRole("button", { name: /^Show \d+ more$/ });
  await expect(more).toBeVisible();
  const before = await page.evaluate(() => document.documentElement.scrollHeight);
  await more.click();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(before);
});

test("the 31-day mode keeps to one percent, because it trades twice", async ({ page }) => {
  let sentLimit = 0;
  await page.route("**/api/coin-check?*", (r) => r.fulfill({ json: { symbol: "PAID", mint: MINT, works: true, sentence: "", cost } }));
  await page.route("**/api/grant", async (r) => { sentLimit = r.request().postDataJSON().maxCostPct; await r.fulfill({ status: 400, json: { error: "stop here" } }); });
  await connect(page);
  await page.getByLabel(/PAID/).check();
  await expect(page.getByTestId("cost-line")).toBeVisible();
  await page.getByLabel("Tax country").selectOption("UK");
  await expect(page.getByTestId("coin-cannot")).toContainText("cannot harvest this coin in the 31-day mode");
  await expect(page.getByLabel("Highest cost of the round trip (%)")).toHaveValue("1");
  await expect(page.getByTestId("accept-cost")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign the permission" }).click();
  await expect(page.getByText("stop here")).toBeVisible();
  expect(sentLimit).toBe(1);
});

test("the server refuses a raised limit for the 31-day mode", async ({ request }) => {
  const r = await request.post("/api/grant", { data: { owner: "6eZVgMDo36XBA3uDZXFWUYLEHKYUnLrtL5w48mxk2GqK", coins: [{ mint: MINT, symbol: "X", multiple: 1, pack: "wait31" }], thresholdPct: 10, minLossUsd: 1, maxCostPct: 5, country: "UK" } });
  expect(r.ok()).toBe(false);
  expect(await r.text()).toContain("trades twice");
});
