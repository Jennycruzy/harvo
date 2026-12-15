import { expect, test, type Page } from "@playwright/test";

const ONE_LINE = /Book the loss\.\s*Keep\sthe\scoin\./;

function watchConsole(page: Page) {
  const bad: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") bad.push(m.text());
  });
  page.on("pageerror", (e) => bad.push(e.message));
  return bad;
}

/** The landing picture opens on the real harvest; the simulated one is the second tab. */
async function showSimulated(page: Page) {
  const tab = page.getByRole("tab", { name: "Same rules on a bigger wallet (simulated)" });
  if (await tab.count()) await tab.click();
}

async function noSideScroll(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
}

test("landing shows the one line, a real run and the attribution", async ({ page }) => {
  const bad = watchConsole(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ONE_LINE);
  await expect(page.getByText(/Harvo is an AI agent on Solana/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /every check is on the record/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Run \d+, / }).first()).toBeVisible();
  await expect(page.getByText("Latest harvest")).toBeVisible();
  await expect(page.getByText("Latest check:")).toBeVisible();
  await expect(page.getByText("Not tax advice. Rules differ by country and may change.")).toBeVisible();
  await expect(page.getByRole("link", { name: "CoinGecko" }).first()).toBeVisible();
  await noSideScroll(page);
  expect(bad).toEqual([]);
});

test("runs page lists runs with counters, and a run opens with its CoinGecko hashes", async ({ page }) => {
  const bad = watchConsole(page);
  await page.goto("/app/runs");
  await expect(page.getByText("Slots run")).toBeVisible();
  await expect(page.getByText(/^Harvests?$/)).toBeVisible();
  await page.getByRole("link", { name: "See the numbers behind this run" }).first().click();
  await expect(page.getByRole("heading", { name: /^Run \d+$/ })).toBeVisible();
  await expect(page.getByText(/sha256/).first()).toBeHidden();
  await page.getByText("Where the numbers came from").first().click();
  await expect(page.getByText(/sha256/).first()).toBeVisible();
  await expect(page.getByText("Receipt chain")).toBeVisible();
  await noSideScroll(page);
  expect(bad).toEqual([]);
});

test("replay is labelled as recorded", async ({ page }) => {
  await page.goto("/app/replay");
  await expect(page.getByText(/^RECORDED \d{4}-\d{2}-\d{2}/)).toBeVisible();
  await noSideScroll(page);
});

test("replay opens on the latest real harvest and keeps the setup-day test reachable", async ({ page }) => {
  await page.goto("/app/replay");
  await expect(page.getByText(/^RECORDED \d{4}-\d{2}-\d{2}/)).toBeVisible();
  await expect(page.getByText(/the latest harvest that landed on chain/)).toBeVisible();
  await expect(page.getByText(/setup-day test: it was started by hand/)).toHaveCount(0);
  await page.getByRole("link", { name: "Replay the setup-day test" }).click();
  await expect(page).toHaveURL(/run=setup/);
  await expect(page.getByText(/Run 1 is the setup-day test/)).toBeVisible();
  await noSideScroll(page);
});

test("the runs page folds quiet checks and stays short on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/app/runs");
  await expect(page.getByRole("heading", { name: "Every run" })).toBeVisible();
  const groups = page.locator("[data-quiet-group]");
  expect(await groups.count()).toBeGreaterThan(0);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThan(8000);
  await groups.first().locator("summary").click();
  await expect(groups.first().getByText(/checked \d+ coins?, nothing (to do|sent)/).first()).toBeVisible();
  await expect(groups.first().getByRole("link", { name: /receipt/ }).first()).toBeVisible();
  await noSideScroll(page);
});

test("the landing counter paints its final value and never shows $0.00", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __seen: string[] }).__seen = [];
    const look = () => {
      const hero = document.querySelector("[role=img][aria-label^='Simulation']");
      if (hero) (window as unknown as { __seen: string[] }).__seen.push(hero.textContent ?? "");
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true });
    setInterval(look, 50);
  });
  await page.goto("/");
  const total = page.locator("[role=img][aria-label^='Simulation'] strong").last();
  await expect(total).toHaveText(/^\$[1-9][\d,]*\.\d\d$/);
  await page.waitForTimeout(9000);
  const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  expect(seen.length).toBeGreaterThan(10);
  expect(seen.filter((t) => t.includes("$0.00"))).toEqual([]);
});

test("the landing counter holds still when motion is reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const total = page.locator("[role=img][aria-label^='Simulation'] strong").last();
  const before = await total.textContent();
  await page.waitForTimeout(6000);
  expect(await total.textContent()).toBe(before);
  expect(before).not.toBe("$0.00");
});

test("a run card explains the harvested coin once and folds the other coins behind a toggle", async ({ page }) => {
  await page.goto("/app/runs");
  const card = page.locator("article", { hasText: /Sold [\d,.]+ \S+ worth \$[\d,.]+, loss booked/ }).first();
  await expect(card.getByText(/Explained by AI now, from the recorded numbers|Explained by AI from the recorded numbers|Written from template/).filter({ visible: true })).toHaveCount(1);
  const toggle = card.getByText("Why for the other coins");
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(card.locator("details", { has: page.getByText("Why for the other coins") }).locator("p").first()).toBeVisible();
  await expect(page.locator("[title*=':free']").first()).toHaveAttribute("title", /:free$/);
});

test("after a landed harvest the dry run no longer offers that coin's old loss and says why", async ({ page, request }) => {
  const runs = (await (await request.get("/api/runs")).json()) as { runs: Array<{ n: number; harvested: number; lossUsd: number }> };
  const harvest = [...runs.runs].reverse().find((r) => r.harvested > 0 && r.lossUsd > 0)!;
  const file = (await (await request.get(`/api/runs?n=${harvest.n}`)).json()) as { owners: Array<{ owner: string; coins: Array<{ symbol: string; code: string }> }> };
  const owner = file.owners.find((o) => o.coins.some((c) => c.code === "HARVESTED"))!;
  const harvested = owner.coins.find((c) => c.code === "HARVESTED")!.symbol;
  const pf = (await (await request.get(`/api/portfolio?wallet=${owner.owner}`)).json()) as { rows: Array<{ symbol: string }>; costResets: Array<{ symbol: string; run: number }> };
  const bare = (x: string) => x.replace(/^\$/, "").toLowerCase();
  expect(pf.costResets.map((r) => bare(r.symbol))).toContain(bare(harvested));
  expect(pf.rows.map((r) => bare(r.symbol))).not.toContain(bare(harvested));
  await page.goto(`/app/dry-run?wallet=${owner.owner}`);
  await expect(page.getByText(new RegExp(`Cost reset by the Harvo harvest in run ${harvest.n} on`)).first()).toBeVisible({ timeout: 90_000 });
});

test("verify explains how the hashes work with a worked example that matches", async ({ page }) => {
  await page.goto("/app/verify");
  await expect(page.getByRole("heading", { name: "How the hashes work" })).toBeVisible();
  await expect(page.getByText(/sha256\(prevHash \+ canonicalJson\)/)).toBeVisible();
  await expect(page.getByText(/Worked example: run \d+, the newest/)).toBeVisible();
  await expect(page.getByText(/sha256sum prints:/)).toBeVisible();
  await expect(page.getByText(/The two match\./)).toBeVisible();
  await noSideScroll(page);
});

test("the latest harvest card on the landing page shows the harvested coin and its reason only", async ({ page }) => {
  await page.goto("/");
  const card = page.locator("section[aria-labelledby=latest] article");
  await expect(card.getByText(/Sold [\d,.]+ \S+ worth \$[\d,.]+, loss booked/).first()).toBeVisible();
  await expect(card.getByText(/is not down enough against your cost/)).toHaveCount(0);
  await expect(card.getByText("Nothing to do")).toHaveCount(0);
});

test("dry run on a public wallet is labelled simulated and shows the checks", async ({ page }) => {
  const bad = watchConsole(page);
  await page.goto("/app/dry-run");
  await page.getByRole("button", { name: "Sample wallet 3" }).click();
  await expect(page.getByText(/SIMULATED, NOTHING SENT/).first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("heading", { name: "Checks on the simulation" })).toBeVisible();
  await expect(page.getByText("Pass", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Data by").first()).toBeVisible();
  await noSideScroll(page);
  expect(bad).toEqual([]);
});

test("dry run rejects something that is not an address", async ({ page }) => {
  await page.goto("/app/dry-run");
  await page.getByLabel("Wallet address").fill("not-an-address");
  await page.getByRole("button", { name: "Simulate a harvest" }).click();
  await expect(page.getByText("That is not a Solana address.")).toBeVisible();
});

test("setup asks for a wallet and explains what is signed", async ({ page }) => {
  const bad = watchConsole(page);
  await page.goto("/app/setup");
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
  await expect(page.getByText("What you will sign")).toBeVisible();
  await expect(page.getByRole("link", { name: "Try it on any wallet first" })).toBeVisible();
  await noSideScroll(page);
  expect(bad).toEqual([]);
});

test("setup preview from a read-only address shows the cap before signing", async ({ page }) => {
  await page.goto("/app/setup?wallet=EccxYg7rViwYfn9EMoNu7sUaV82QGyFt6ewiQaH1GYjv");
  await expect(page.getByText("1. Choose coins to watch")).toBeVisible({ timeout: 60_000 });
  const box = page.getByRole("checkbox").first();
  await box.check();
  await expect(page.getByText("You sign one permission. It lets the agent move at most:")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign the permission" })).toBeDisabled();
  await noSideScroll(page);
});

test("verify page checks the real record in the browser", async ({ page }) => {
  await page.goto("/app/verify");
  await page.getByRole("button", { name: "Check every run" }).click();
  // The page must finish, and the hash chain must hold. A receipt that has not landed yet is reported plainly
  // (the agent reposts it in a later run), so the final line may be either outcome.
  await expect(page.getByText(/Everything checks out\.|Some checks failed\./)).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/does not link|hash does not match/)).toHaveCount(0);
});

test("every page answers in under three seconds once warm, and Verify finishes the whole record in under thirty", async ({ request, page }) => {
  for (const path of ["/", "/app/runs", "/app/runs/59", "/app/replay", "/app/verify"]) {
    await request.get(path);
    const t0 = Date.now();
    const res = await request.get(path);
    expect(res.ok(), path).toBe(true);
    expect(Date.now() - t0, `${path} warm`).toBeLessThan(3000);
  }
  await page.goto("/app/verify");
  const t0 = Date.now();
  await page.getByRole("button", { name: "Check every run" }).click();
  await expect(page.getByTestId("verify-progress")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Everything checks out\.|Some checks failed\./)).toBeVisible({ timeout: 30_000 });
  expect(Date.now() - t0).toBeLessThan(30_000);
  await expect(page.getByText(/does not link|hash does not match/)).toHaveCount(0);
});

test("the landing counters come from one read: receipts never exceed runs", async ({ page }) => {
  await page.goto("/");
  const card = (name: string) => page.locator("dl >> div", { has: page.getByText(name, { exact: true }) }).first();
  const text = await card("Receipts").innerText();
  const receipts = Number(text.match(/^\s*Receipts\s*\n+\s*(\d+)/)?.[1]);
  const runs = Number(text.match(/of (\d+) runs/)?.[1]);
  expect(Number.isFinite(receipts) && Number.isFinite(runs)).toBe(true);
  expect(receipts).toBeLessThanOrEqual(runs);
});

test("ask why answers from the run file only", async ({ page }) => {
  await page.goto("/app/runs/2");
  await page.getByLabel("Your question").fill("why was POPCAT skipped?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByText(/POPCAT/).first()).toBeVisible();
  await expect(page.getByText("Taken straight from the run file.")).toBeVisible();
});

test("run 59 leads with one sentence, the outcome, the link and four numbers, and keeps the tables closed", async ({ page }) => {
  await page.goto("/app/runs/59");
  const main = page.locator("main");
  const text = await main.innerText();
  expect(text.length).toBeLessThan(2500);
  await expect(page.getByText("Sold", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Round trip cost", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /on Solscan/ }).first()).toBeVisible();
  for (const name of ["Where the numbers came from", "Checks on the simulation", "The quote and the swap"]) {
    const d = page.locator("details", { has: page.getByText(name, { exact: true }) }).first();
    await expect(d).toBeVisible();
    expect(await d.evaluate((e) => (e as HTMLDetailsElement).open)).toBe(false);
  }
  await noSideScroll(page);
});

test("ask why answers the question that was asked, with formatted numbers and the field it came from", async ({ page }) => {
  await page.goto("/app/runs/59");
  await page.getByLabel("Your question").fill("how much was it worth?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByText(/were worth \$0\.06929, at the CoinGecko price of \$0\.00001795 each/)).toBeVisible();
  await expect(page.getByText(/From the run field: numbers\.valueUsd/)).toBeVisible();
  expect(await page.locator("#ask").locator("..").innerText()).not.toMatch(/\d\.\d{9,}/);
});

test("blink links are shown on setup and in the footer, and point at dial.to", async ({ page }) => {
  await page.goto("/app/setup");
  await expect(page.getByRole("heading", { name: "Use it from a link" })).toBeVisible();
  const first = page.getByRole("link", { name: "Open on dial.to" }).first();
  await expect(first).toHaveAttribute("href", /^https:\/\/dial\.to\/\?action=solana-action%3A/);
  await expect(page.getByText(/Plain link:/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Grant on dial.to" })).toBeVisible();
  await noSideScroll(page);
});

test("landing is its own page and leads into the app for the simulation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "On this page" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Try it now, with no wallet and no money" })).toBeVisible();
  await page.getByRole("link", { name: "Simulate on a sample wallet" }).click();
  await expect(page).toHaveURL(/\/app\/dry-run\?wallet=/);
  await expect(page.getByText("SIMULATED, NOTHING SENT").first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/whose simulation passes every check|None of these coins can be harvested right now/).first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});

for (const width of [375, 390, 768, 1440]) {
  test(`every app link is reachable and nothing overflows at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/app", "/app/runs", "/app/verify"]) {
      await page.goto(path);
      for (const name of ["Portfolio", "Every run", "Try a wallet", "Replay", "Verify", "Set up"]) {
        const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true });
        await expect(link).toBeVisible();
        const box = await link.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      }
      await noSideScroll(page);
    }
  });
}
test("setup names the wallet whose grant is shown, and a real holder is never called the demo wallet", async ({ page }) => {
  await page.goto("/app/setup");
  const h = page.getByRole("heading", { name: /^Live grant: / });
  await expect(h).toBeVisible();
  const text = (await h.textContent()) ?? "";
  expect(text).toMatch(/A real holder's wallet \(signed in Phantom on 14 Dec\)|Demo wallet \(set up by the team\)/);
  const body = (await page.locator("main").textContent()) ?? "";
  if (/6eZV/.test(body)) expect(body).not.toMatch(/demo wallet[^.]{0,80}6eZV/i);
});

test("setup shows the live grant without a wallet connected", async ({ page }) => {
  await page.goto("/app/setup");
  await expect(page.getByRole("heading", { name: /^Live grant: / })).toBeVisible();
  await expect(page.getByText(/Connect wallet to make your own/)).toBeVisible();
  await expect(page.getByText(/budget left [\d.,]+ |Budget used, by design|signed for [\d.,]+ /).first()).toBeVisible();
  await noSideScroll(page);
});

test("runs are labelled setup day or every 30 minutes on their own", async ({ page }) => {
  await page.goto("/app/runs");
  await expect(page.getByText("Every 30 minutes on its own").first()).toBeVisible();
  await expect(page.getByText("Setup day: started by hand while testing").first()).toBeVisible();
});

test("dry run shows plain check sentences, the dip step and the similar-coin step", async ({ page }) => {
  await page.goto("/app/dry-run");
  await page.getByRole("button", { name: "Sample wallet 3" }).click();
  await expect(page.getByText(/SIMULATED, NOTHING SENT/).first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText("The agent kept nothing: no SOL or coins left in its accounts.").first()).toBeVisible();
  await expect(page.getByText(/Step: the dip, from live candles/)).toBeVisible();
  await expect(page.getByText(/Step: a similar coin/)).toBeVisible();
  await expect(page.getByText(/Written from template|Explained by AI from the recorded numbers/).first()).toBeVisible();
  await expect(page.getByText(/agent wSOL \d|approves: \d/)).toHaveCount(0);
  await noSideScroll(page);
});

test("runs page says no loss booked yet while the total is zero", async ({ page }) => {
  await page.goto("/app/runs");
  const tile = page.locator("div.card", { hasText: "Loss booked" });
  const text = await tile.innerText();
  if (/None yet/.test(text)) await expect(tile.getByText(/No loss booked yet — next check \d\d:\d\d UTC/)).toBeVisible();
  else expect(text).not.toMatch(/\$0\.00/);
});

test("with no wallet in the browser, connect offers to reopen this page in Phantom or Solflare", async ({ page }) => {
  await page.goto("/app/setup");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  const phantom = page.getByRole("link", { name: "Open in Phantom" });
  await expect(phantom).toBeVisible();
  const href = await phantom.getAttribute("href");
  expect(href).toMatch(/^https:\/\/phantom\.app\/ul\/browse\/https?%3A%2F%2F.*%2Fapp%2Fsetup\?ref=https?%3A%2F%2F/);
  await expect(page.getByRole("link", { name: "Open in Solflare" })).toHaveAttribute("href", /^https:\/\/solflare\.com\/ul\/v1\/browse\//);
  await noSideScroll(page);
});

test("a harvest that did not land shows the plain line first, its signature as text, and the old reason folded", async ({ page }) => {
  const idx = (await (await page.request.get("/api/runs")).json()) as { runs: Array<{ n: number; codes: Record<string, number> }> };
  const pending = idx.runs.find((r) => r.codes.PENDING);
  test.skip(!pending, "no sent-only harvest in the record");
  await page.goto(`/app/runs/${pending!.n}`);
  await expect(page.getByText("Sent, did not land. Nothing was sold.").first()).toBeVisible();
  await expect(page.getByText("(not found on chain)")).toBeVisible();
  await expect(page.locator("a[href*='solscan.io/tx/4auovhyA']")).toHaveCount(0);
  await expect(page.getByText("Reason written when it was sent")).toBeVisible();
});

test("a receipt that never landed links the repair memo and says which run posted it", async ({ page }) => {
  const idx = (await (await page.request.get("/api/runs")).json()) as { runs: Array<{ n: number; memoSig: string | null }> };
  test.skip(idx.runs.length < 11, "the record has no repaired runs");
  await page.goto("/app/runs/9");
  await expect(page.getByText(/Receipt posted again by run 11/)).toBeVisible();
  await page.goto("/app/runs/10");
  await expect(page.getByText(/Receipt posted again by run 11/)).toBeVisible();
});

test("the counters count loss-booking harvests apart from the setup-day test, and every anchored receipt", async ({ page }) => {
  await page.goto("/app/runs");
  const tile = page.locator("div.card", { hasText: "Receipts" }).first();
  const m = (await tile.innerText()).match(/(\d+) of (\d+)/);
  expect(m).not.toBeNull();
  expect(m![1]).toBe(m![2]);
  await expect(page.locator("div.card", { hasText: /^Harvests?/ }).getByText("plus 1 setup-day test")).toBeVisible();
});

for (const [width, slots] of [[1440, 48], [390, 24]] as const) {
  test(`the day strip shows ${slots} bars with no gap at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.waitForTimeout(5000);
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll(".strip .slot")].filter((e) => getComputedStyle(e).display !== "none").map((e) => { const b = e.getBoundingClientRect(); return { left: b.left, width: b.width, height: b.height }; }),
    );
    expect(boxes).toHaveLength(slots);
    expect(boxes.every((b) => b.height >= 8 && b.width >= 4)).toBe(true);
    const step = boxes[1]!.left - boxes[0]!.left;
    for (let i = 1; i < boxes.length; i++) expect(Math.abs(boxes[i]!.left - boxes[i - 1]!.left - step)).toBeLessThan(1.5);
  });
}

test("portfolio does not claim nothing is below cost when coins are below it by less than the minimum", async ({ page, request }) => {
  const res = await request.get("/api/portfolio?wallet=" + (process.env.TINY_WALLET ?? ""));
  test.skip(!process.env.TINY_WALLET || !res.ok(), "needs a wallet whose coins are all under the minimum loss");
  await page.goto("/app");
  await page.getByPlaceholder(/paste any address/i).fill(process.env.TINY_WALLET!);
  await page.getByRole("button", { name: "Look" }).click();
  await expect(page.getByText(/below your average cost, but none is down by \$1 or more/)).toBeVisible({ timeout: 60_000 });
});

test("a coin whose budget is used up says so and offers the Blink and the setup page", async ({ page }) => {
  const row = { mint: "Mint1111111111111111111111111111111111111", symbol: "SPENT", name: "Spent", decimals: 6, units: 100, balanceRaw: "100000000", ata: "", tokenProgram: "", priceUsd: 0.5, valueUsd: 50, avgCostUsd: 1, lossUsd: 50, lossPct: 50, costReset: null, eligible: true, reason: null, note: null, poolReserveUsd: 2_000_000 };
  await page.route("**/api/portfolio**", (r) => r.fulfill({ json: { wallet: "W", costResets: [], rows: [row], belowCostCount: 1, belowCostAll: 1, totalLossUsd: 50, refs: [] } }));
  await page.route("**/api/budget**", (r) => r.fulfill({ json: { spent: [{ mint: row.mint, symbol: "SPENT" }], topUp: null, watched: [row.mint] } }));
  await page.goto("/app");
  await page.getByPlaceholder(/paste any address/i).fill("EccxYg7rViwYfn9EMoNu7sUaV82QGyFt6ewiQaH1GYjv");
  await page.getByRole("button", { name: "Look" }).click();
  const hint = page.locator("[data-topup]");
  await expect(page.getByText("The budget was used, by design: one harvest per grant.").first()).toBeVisible();
  await expect(page.getByText(/nothing left to harvest on it\. Top up only for a coin that falls again/).first()).toBeVisible();
  expect(await page.locator("main").innerText()).not.toMatch(/something is wrong|failed|error/i);
  await expect(hint.getByRole("link", { name: /Top up with a Blink on dial\.to/ })).toHaveAttribute("href", /^https:\/\/dial\.to\/\?action=solana-action%3A.*topup%3Fcoins%3DMint1111/);
  await expect(hint.getByRole("link", { name: "Top up on the setup page" })).toHaveAttribute("href", "/app/setup");
});

test("the similar coin step says why when there is none", async ({ page }) => {
  await page.goto("/app/dry-run");
  await page.getByRole("button", { name: "Sample wallet 1" }).click();
  const step = page.locator("section.card-line", { has: page.getByRole("heading", { name: "Step: a similar coin" }) });
  await expect(step).toBeVisible({ timeout: 90_000 });
  const text = await step.innerText();
  expect(text).not.toMatch(/passed the token check with a pool of \$250,000 or more\./);
  expect(text).toMatch(/would be|lists no category|passed\. The deepest|No other coin was found|No close match for/);
});

test("run 1 and the runs page tell the same story about when the timer started", async ({ page }) => {
  const note = /Runs 1 to 8 were started by hand while the agent was being set up\. From run 9 on, a timer runs the agent every 30 minutes on its own\./;
  await page.goto("/app/runs/1");
  await expect(page.getByText(note)).toBeVisible();
  await expect(page.getByText(/Scheduled runs start at run 2/)).toHaveCount(0);
  await page.goto("/app/runs");
  await expect(page.getByText(note)).toBeVisible();
});

test("setup reads the budget from the chain: a used-up permission is not shown as live budget", async ({ page }) => {
  await page.goto("/app/setup");
  const grant = page.locator("#live-grant").locator("..");
  await expect(grant).toBeVisible();
  await expect(grant.getByText(/budget 3,860/)).toHaveCount(0);
  const used = grant.locator("[data-budget-used-up]");
  if (await used.count()) {
    await expect(used.first()).toHaveText("Budget used, by design");
    await expect(grant.getByRole("link", { name: "Top up" })).toBeVisible();
  } else {
    await expect(grant.getByText(/budget left|could not be read|Another app/).first()).toBeVisible();
  }
});

test("a daily note written before the counting fix is labelled, and never shown on the landing page", async ({ page }) => {
  const idx = (await (await page.request.get("/api/runs")).json()) as { runs: Array<{ n: number }> };
  let withNote: number | null = null;
  for (const r of idx.runs) {
    const f = (await (await page.request.get(`/api/runs?n=${r.n}`)).json()) as { note?: { v?: number } };
    if (f.note && (f.note.v ?? 1) < 2) { withNote = r.n; break; }
  }
  test.skip(withNote === null, "the record has no older note");
  await page.goto(`/app/runs/${withNote}`);
  await expect(page.getByText("Older note, written before a counting fix; see the runs for that day.").first()).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Older note, written before a counting fix")).toHaveCount(0);
  await expect(page.locator("section[aria-labelledby=latest]").getByText("Daily note.")).toHaveCount(0);
});

test("no page shows a minus in front of zero percent", async ({ page }) => {
  for (const path of ["/", "/app/runs", "/app/runs/59", "/app/replay"]) {
    await page.goto(path);
    expect(await page.locator("body").innerText()).not.toMatch(/-0\.0+%/);
  }
});

test("the landing picture says in its own words that the loss is simulated, and links to the real harvest", async ({ page }) => {
  await page.goto("/");
  await showSimulated(page);
  const hero = page.locator("[role=img][aria-label^='Simulation']");
  await expect(hero.getByText("Loss it would book (simulated)")).toBeVisible();
  await expect(hero.getByText("Simulation", { exact: true })).toBeVisible();
  await expect(hero.getByText(/^Loss booked$/)).toHaveCount(0);
  const link = page.getByRole("link", { name: /^See the real harvest \(run \d+\)$/ });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/app\/runs\/\d+$/);
  await noSideScroll(page);
});

test("the landing page and the dry run describe the daily range in the same words and the same window", async ({ page }) => {
  await page.goto("/");
  const body = await page.locator("body").innerText();
  expect(body).not.toMatch(/last 30 days/);
  expect(body).toMatch(/Over the last \d+ whole days? \(hourly CoinGecko candles\) the median gap between a day's high and low was \d+\.\d% for WIF, \d+\.\d% for BONK and \d+\.\d% for POPCAT/);
});

test("the 31-day mode is shown plainly for the UK, Canada and Australia on setup and on the landing page", async ({ page }) => {
  for (const path of ["/app/setup", "/"]) {
    await page.goto(path);
    const modes = page.locator("[data-pack-modes]");
    await expect(modes.getByText("UK, Canada and Australia: the 31-day mode")).toBeVisible();
    await expect(modes.getByText(/buys the coin back after 31 days/)).toBeVisible();
    await expect(modes.getByText("United States: same coin, at once")).toBeVisible();
    await noSideScroll(page);
  }
});

test("the honeypot field is not shown as a bare 'unknown'", async ({ page }) => {
  await page.goto("/app/runs/59");
  await page.getByText("Where the numbers came from").first().click();
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/isHoneypot:\s*unknown/);
  expect(text).toMatch(/Honeypot flag: CoinGecko gives no honeypot flag for this coin/);
});

test("the landing page and the app lead with what the agent did on its own, with a link to each run", async ({ page }) => {
  for (const path of ["/", "/app"]) {
    await page.goto(path);
    const line = page.getByTestId("own-work");
    await expect(line).toContainText(/Harvested on its own \d+ times?: a real holder's coin \(run 59\) and .+ on our demo wallet \(runs? [\d, ]+\)/);
    for (const r of ["59", "65", "66"]) await expect(line.getByRole("link", { name: r, exact: true })).toHaveAttribute("href", `/app/runs/${r}`);
    await line.getByRole("link", { name: "59", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/runs\/\d+/);
  }
});

test("the landing picture is the biggest sample wallet, dated, and the sample button runs its simulation", async ({ page }) => {
  await page.goto("/");
  await showSimulated(page);
  const hero = page.getByRole("img", { name: /Simulation on a real wallet/ });
  await expect(hero).toBeVisible();
  await expect(page.getByText(/A real wallet, read \d+ \w+\. Simulated, nothing sent\./)).toBeVisible();
  await expect(hero).toHaveAttribute("aria-label", /\$[\d,]+\.\d\d of losses it would book/);
  await page.getByRole("link", { name: "Simulate on a sample wallet" }).click();
  await expect(page).toHaveURL(/\/app\/dry-run\?wallet=/);
  await expect(page.getByText("SIMULATED, NOTHING SENT").first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/passed/i).first()).toBeVisible();
});

test("the real harvest means the same run on the landing hero, the Latest harvest card and Replay, and it is a real holder's", async ({ page }) => {
  await page.goto("/");
  await showSimulated(page);
  const link = page.getByRole("link", { name: /^See the real harvest \(run \d+\)$/ });
  const n = (await link.textContent())!.match(/run (\d+)/)![1]!;
  await expect(page.locator("section[aria-labelledby=latest] a[href=\"/app/runs/" + n + "\"]").first()).toBeVisible();
  await page.goto("/app/replay");
  await expect(page.getByText(new RegExp(`Run ${n}, the latest harvest that landed on chain for a real holder's wallet`))).toBeVisible();
  const rec = await (await page.request.get(`https://raw.githubusercontent.com/Jennycruzy/harvo-record/data/runs/index.json`)).json();
  expect(rec.runs.some((r: { n: number }) => r.n === Number(n))).toBe(true);
});

test("a run page and a run card group the coins under one header per wallet", async ({ page }) => {
  await page.goto("/app/runs/59");
  const holder = page.locator("section.wallet-group", { has: page.locator("h3[data-wallet=holder]") });
  const demo = page.locator("section.wallet-group", { has: page.locator("h3[data-wallet=demo]") });
  await expect(holder.locator("h3[data-wallet=holder]")).toContainText("A real holder's wallet (signed in Phantom on 14 Dec)");
  await expect(holder.getByText(/\breal\b/i).first()).toBeVisible();
  await expect(demo.locator("h3[data-wallet=demo]")).toContainText("Demo wallet (set up by the team)");
  await expect(holder.getByText(/POPCAT|FARTCOIN|\bWIF\b/)).toHaveCount(0);
  await page.goto("/app/runs");
  await expect(page.locator("h3[data-wallet=holder]").first()).toBeVisible();
});

test("harvests show the value sold next to the loss booked, and the runs page says what a sample wallet would book", async ({ page }) => {
  await page.goto("/app/runs/59");
  await expect(page.getByText("Value sold").first()).toBeVisible();
  await expect(page.getByText("Loss booked").first()).toBeVisible();
  await page.goto("/app/runs");
  await expect(page.getByText(/Sold [\d,.]+ \S+ worth \$[\d,.]+, loss booked \$[\d,.]+ against cost/).first()).toBeVisible();
  await expect(page.getByTestId("sample-line")).toHaveText(/^Real wallets so far are small; on sample wallet 1 the same checks would book \$[\d,]+\.\d\d \(simulated\)\.$/);
});

test("a sample wallet shows its saved result at once and can be run live again, with the steps listed as they happen", async ({ page }) => {
  await page.goto("/app/dry-run");
  await page.getByRole("button", { name: "Sample wallet 1" }).click();
  await expect(page.getByText("SIMULATED, NOTHING SENT").first()).toBeVisible({ timeout: 2000 });
  const saved = page.getByTestId("saved-result");
  await expect(saved).toContainText(/Saved result, simulated \d{4}-\d{2}-\d{2} \d\d:\d\d UTC/);
  await saved.getByRole("button", { name: "Run it live again" }).click();
  await expect(page.getByTestId("dry-steps")).toBeVisible({ timeout: 2000 });
  await expect(page.getByTestId("dry-steps").getByText(/Reading your coins and what you paid for them from CoinGecko/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("SIMULATED, NOTHING SENT").first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("saved-result")).toHaveCount(0);
  await expect(page.getByText(/It picked|None of these coins/).first()).toBeVisible();
});

test("a wallet that is not a saved sample lists the steps as they happen, the first one within two seconds", async ({ page }) => {
  await page.goto("/app/dry-run");
  await page.getByLabel("Wallet address").fill("6eZVgMDo36XBA3uDZXFWUYLEHKYUnLrtL5w48mxk2GqK");
  await page.getByRole("button", { name: /Simulate a harvest/ }).click();
  await expect(page.getByTestId("dry-steps").getByText(/Starting a read-only simulation/)).toBeVisible({ timeout: 2000 });
  await expect(page.getByTestId("dry-steps").getByText(/Reading your coins and what you paid for them/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("SIMULATED, NOTHING SENT").first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("dry-steps")).toHaveCount(0);
});

test("a harvest card and a run page say which venue each leg used", async ({ page }) => {
  await page.goto("/app/runs/59");
  await expect(page.locator("[data-venues]").first()).toHaveText(/^Sold on .+, bought back on .+ \((same venue: no other route|different venue)\)\.$/);
  await page.goto("/");
  await expect(page.locator("section[aria-labelledby=latest] [data-venues]").first()).toContainText(/Sold on .+, bought back on/);
});

test("ask why has four suggested questions and answers a two-part question in full", async ({ page }) => {
  await page.goto("/app/runs/59");
  const chips = page.getByRole("list", { name: "Suggested questions" }).getByRole("button");
  await expect(chips).toHaveText(["Why this coin?", "What was it worth?", "What did it cost?", "What did I keep?"]);
  await chips.nth(3).click();
  await expect(page.getByText(/You held [\d,.]+ real before and [\d,.]+ real after/)).toBeVisible();
  await page.getByLabel("Your question").fill("why did it sell real and how much did the holder keep?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText(/You held [\d,.]+ real before/)).toBeVisible();
  await expect(page.getByText(/From the run field: .*reason\.text.*before\.ownerUnits/)).toBeVisible();
});

test("the landing page says why it checks every 30 minutes once, in the steps", async ({ page }) => {
  await page.goto("/");
  const why = /lower price before 31 Dec, which books a bigger loss; nothing is sent unless every check passes\./;
  await expect(page.locator("#how").locator("..").locator("..").getByText(why)).toBeVisible();
  expect(((await page.locator("main").innerText()).match(/Why every 30 minutes/gi) ?? []).length).toBe(1);
  expect(((await page.locator("main").innerText()).match(/lower price before 31 Dec/g) ?? []).length).toBe(1);
});

test("setup does not send you to the setup page, and the landing page does", async ({ page }) => {
  await page.goto("/app/setup");
  await expect(page.locator("[data-pack-modes]")).not.toContainText("on the setup page");
  await expect(page.locator("[data-pack-modes]")).toContainText("Pick your country below");
  await page.goto("/");
  await expect(page.locator("[data-pack-modes]")).toContainText("Pick your country on the setup page");
});

test("the phone strip keeps the orange harvest bars of the day", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/");
  const strip = page.locator(".strip").first();
  const harvests = await strip.locator("a.slot.harvest").evaluateAll((els) => els.map((e) => getComputedStyle(e).display));
  const all = await strip.locator("a.slot.harvest").count();
  expect(harvests.every((d) => d !== "none")).toBe(true);
  expect(all).toBeGreaterThan(0);
  const shown = await strip.locator(".slot").evaluateAll((els) => els.filter((e) => getComputedStyle(e).display !== "none").length);
  expect(shown).toBe(24);
});

for (const width of [375, 390, 1440]) {
  test(`the app nav stays on one row at ${width} px, and the footer sits at the bottom of a short page`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app");
    const tops = await page.getByRole("navigation", { name: "Main" }).getByRole("link").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops.map((t) => Math.round(t / 6))).size).toBe(1);
    await noSideScroll(page);
    const gap = await page.evaluate(() => {
      const f = document.querySelector("footer")!.getBoundingClientRect();
      return Math.round(window.innerHeight - f.bottom);
    });
    expect(Math.max(0, gap)).toBeLessThanOrEqual(1);
  });
}

test("percents are shown with at most two decimals", async ({ page }) => {
  for (const path of ["/app/runs/59", "/app/runs", "/app/replay"]) {
    await page.goto(path);
    expect(await page.locator("main").innerText()).not.toMatch(/\d+\.\d{3,}%/);
  }
});

test("the watched sample wallets are shown as simulated and never enter the real counters", async ({ page }) => {
  await page.goto("/app/runs");
  const line = page.getByTestId("watched-line");
  test.skip((await line.count()) === 0, "no run in the record carries a watched field yet");
  await expect(line).toContainText(/Watching \d+ public wallets?: today the same checks would book \$[\d,]+\.\d\d across \d+ coins? \(simulated, nothing sent\)/);
  await expect(line.getByRole("link", { name: "sample wallet 1" })).toHaveAttribute("href", /\/app\/dry-run\?wallet=/);
  const watchedAmount = (await line.textContent())!.match(/book (\$[\d,]+\.\d\d)/)![1]!;
  const counters = await page.locator("dl.num").first().innerText();
  expect(counters).not.toContain(watchedAmount);
  await page.goto("/");
  await expect(page.getByTestId("watched-line")).toContainText("simulated, nothing sent");
});

test("every coin in the landing picture is the picked, passing coin of the saved dry run for sample wallet 1", async ({ page }) => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const saved = JSON.parse(readFileSync(join(process.cwd(), "lib", "sample-results.json"), "utf8")) as Record<string, { canHarvest: boolean; picked: { symbol: string }; outcome: { numbers: { lossUsd: number } } }>;
  await page.goto("/");
  await page.getByRole("link", { name: "Simulate on a sample wallet" }).click();
  await expect(page.getByTestId("saved-result")).toBeVisible({ timeout: 5000 });
  const heading = (await page.getByRole("heading", { name: /^It picked / }).textContent())!;
  const wallet = new URL(page.url()).searchParams.get("wallet")!;
  const result = saved[wallet]!;
  expect(result.canHarvest).toBe(true);
  expect(heading).toContain(result.picked.symbol);
  await page.goto("/");
  await showSimulated(page);
  const hero = page.getByRole("img", { name: /Simulation on a real wallet/ });
  const label = (await hero.getAttribute("aria-label"))!;
  expect(label).toMatch(/^Simulation on a real wallet: 1 coin below cost/);
  const booked = `$${result.outcome.numbers.lossUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  expect(label).toContain(booked);
  await expect(hero.getByText(result.picked.symbol, { exact: true }).first()).toBeVisible();
  await expect(hero.getByText("WETH")).toHaveCount(0);
});

test("amounts on cards and run pages show at most two decimals; the full figures stay under All the numbers", async ({ page }) => {
  await page.goto("/app/runs/59");
  const lead = page.locator("section.card-line").first();
  expect(await lead.locator("dl").first().innerText()).not.toMatch(/\d\.\d{3,}/);
  await expect(lead.getByText("3,860.02 real").first()).toBeVisible();
  await lead.getByText("All the numbers for this coin").click();
  await expect(lead.getByText(/3,860\.024983 real/).first()).toBeVisible();
  await page.goto("/app/runs");
  expect(await page.locator("article").first().innerText()).not.toMatch(/Sold [\d,]+\.\d{3,}/);
});

test("no footer line ends with a stray separator dot", async ({ page }) => {
  for (const path of ["/", "/app", "/app/runs"]) {
    await page.goto(path);
    const lines = await page.locator("footer p").allInnerTexts();
    for (const l of lines) expect(l.trim()).not.toMatch(/[·•|]$/);
    await expect(page.locator("footer").getByRole("link", { name: "Limits and safety" })).toBeVisible();
  }
});

test("the landing picture opens on the real harvest, with its Solscan link, before any simulated number", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("tab");
  await expect(tabs.first()).toHaveText(/^Real \(run \d+\)$/);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(1)).toHaveText("Same rules on a bigger wallet (simulated)");
  const real = page.getByTestId("hero-real");
  await expect(real).toBeVisible();
  await expect(real).toContainText("signed by a real holder, booked by the agent on its own");
  await expect(real.getByRole("link", { name: /Solscan/ })).toHaveAttribute("href", /^https:\/\/solscan\.io\/tx\//);
  await expect(page.getByRole("img", { name: /Simulation on a real wallet/ })).toBeHidden();
  // The first dollar figure on the page is the real one, not the simulated one.
  const firstMoney = (await page.locator("main").innerText()).match(/\$[\d,]+\.\d\d/)![0];
  expect(await real.innerText()).toContain(firstMoney);
  await tabs.nth(1).click();
  await expect(page.getByRole("img", { name: /Simulation on a real wallet/ })).toBeVisible();
  await expect(real).toBeHidden();
});

for (const width of [375, 390, 1440]) {
  test(`nothing in the landing picture overflows its card at ${width}px, and big amounts are short`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await showSimulated(page);
    const hero = page.getByRole("img", { name: /Simulation on a real wallet/ });
    await expect(hero).toBeVisible();
    const bad = await hero.evaluate((root) => {
      const card = root.querySelector<HTMLElement>(".bg-white")!.getBoundingClientRect();
      const out: string[] = [];
      root.querySelectorAll<HTMLElement>("*").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0) return;
        if (r.right > card.right + 0.5 || r.left < card.left - 0.5) out.push(`${el.tagName} ${el.textContent?.slice(0, 30)}`);
        if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== "visible") out.push(`clipped ${el.textContent?.slice(0, 30)}`);
      });
      return out;
    });
    expect(bad).toEqual([]);
    const text = await hero.innerText();
    expect(text).not.toMatch(/\d{1,3}(,\d{3}){2,}/);
    expect(text).toMatch(/\d+(\.\d+)?[MB] of \d+(\.\d+)?[MB] \w+ \(capped by pool depth\)/);
    expect(text).toMatch(/after a \d+\.\d\d% round trip cost/);
    // Numbers are never broken across lines: each amount sits on one line.
    const lines = await hero.locator(".nowrap").evaluateAll((els) => els.map((e) => e.getClientRects().length));
    expect(Math.max(...lines)).toBe(1);
  });
}

test("the runs page says plainly that the used budget is by design, in a calm tone", async ({ page }) => {
  await page.goto("/app/runs");
  const note = page.getByTestId("budget-note");
  test.skip((await note.count()) === 0, "no run in the record has a used budget");
  await expect(note).toContainText("by design: one harvest per grant");
  await expect(note).toContainText("no longer below cost");
  await expect(note).not.toContainText(/wrong|error|failed/i);
});

test("a template reason on a landed harvest is explained again on view when a key is set, with the stored one behind a toggle", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/app/runs/65");
  const now = page.getByTestId("reason-now");
  // The page has finished streaming when goto returns, so either the new explanation is there or the stored template is all there is (no key set).
  if (!(await now.count())) {
    expect(await page.locator("p:has-text('Written from template')").count()).toBeGreaterThan(0);
    return;
  }
  {
    await expect(now).toContainText("Explained by AI now, from the recorded numbers");
    const toggle = page.getByTestId("reason-stored");
    await expect(toggle.getByText("Reason written when it was sent")).toBeVisible();
    await toggle.getByText("Reason written when it was sent").click();
    await expect(toggle.getByText("Written from template")).toBeVisible();
    // Every number in the new text is one the run records.
    const text = (await now.innerText()).split("Explained by AI now")[0]!;
    const run = await (await page.request.get("/api/runs?n=65")).json();
    const record = JSON.stringify(run);
    for (const m of text.match(/\d[\d,]*\.?\d*/g) ?? []) {
      const plain = m.replace(/,/g, "");
      expect(record.includes(plain) || record.includes(String(Number(plain))) || /^\d{1,2}$/.test(plain) || Math.abs(Number(plain)) < 100, `number ${m} is not in the record`).toBe(true);
    }
  }
  await noSideScroll(page);
});

test("the main pages are served from the cache and refreshed in the background", async ({ request }) => {
  for (const path of ["/", "/app", "/app/runs", "/app/runs/59", "/app/replay", "/app/runs?f=harvested", "/app/replay?run=setup"]) {
    await request.get(path);
    const t0 = Date.now();
    const res = await request.get(path);
    expect(res.ok(), path).toBe(true);
    expect(Date.now() - t0, `${path} warm`).toBeLessThan(1500);
    // Self-hosted Next sends s-maxage=60; Vercel sends max-age=0 to clients and shows its cache in x-vercel-cache.
    const h = res.headers();
    const cached = /s-maxage=60/.test(h["cache-control"] ?? "") || /^(HIT|STALE|PRERENDER)$/i.test(h["x-vercel-cache"] ?? "");
    expect(cached, `${path}: cache-control "${h["cache-control"]}", x-vercel-cache "${h["x-vercel-cache"]}"`).toBe(true);
  }
});

test("the filtered runs list and the setup replay keep their addresses and their content", async ({ page }) => {
  await page.goto("/app/runs?f=harvested");
  await expect(page.getByRole("link", { name: "Harvested" })).toHaveAttribute("aria-current", "page");
  await page.goto("/app/replay?run=setup");
  await expect(page.getByText(/Run 1 is the setup-day test/)).toBeVisible();
});

test("the warm route asks for the cached pages", async ({ request }) => {
  const res = await request.get("/api/warm");
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { warmed: Array<{ path: string; ok: boolean }> };
  expect(body.warmed.map((w) => w.path)).toEqual(expect.arrayContaining(["/", "/app", "/app/runs", "/app/replay"]));
  expect(body.warmed.every((w) => w.ok)).toBe(true);
});

test("a harvest opens with the loss, how far below cost, and the coin kept, before the value sold", async ({ page }) => {
  const order = async (root: ReturnType<typeof page.locator>) => {
    const labels = await root.locator("[data-key-numbers] small, [data-key-numbers] dt").allInnerTexts();
    return labels.map((l) => l.trim());
  };
  for (const path of ["/app/runs/59", "/app/replay"]) {
    await page.goto(path);
    const keys = await order(page.locator("main"));
    expect(keys.slice(0, 3), path).toEqual(["Loss booked", "Below cost", "Coin kept"]);
    expect(keys.indexOf("Value sold"), path).toBeGreaterThan(2);
    await expect(page.locator("[data-key-numbers]").first()).toContainText("$5.53");
    await expect(page.locator("[data-key-numbers]").first()).toContainText("98.76%");
    await expect(page.locator("[data-key-numbers]").first()).toContainText("3,840.75 real");
  }
  await page.goto("/");
  const real = page.getByTestId("hero-real");
  const keys = await real.locator("[data-key-numbers] small").allInnerTexts();
  expect(keys.slice(0, 3)).toEqual(["Loss booked", "Below cost", "Coin kept"]);
  await expect(real).toContainText("3,840.75 real");
});

test("the runs page opens with the agent's status from the latest run", async ({ page, request }) => {
  await page.goto("/app/runs");
  const line = page.getByTestId("agent-status");
  await expect(line).toHaveText(/^Watching \d+ coins? on \d+ wallets?\. Next check \d\d:\d\d UTC\.$/);
  const idx = (await (await request.get("/api/runs")).json()) as { runs: Array<{ slot: string }> };
  const next = new Date(Date.parse(idx.runs.at(-1)!.slot) + 30 * 60_000).toISOString().slice(11, 16);
  await expect(line).toContainText(`Next check ${next} UTC`);
  // It sits above the counters.
  const y = async (loc: ReturnType<typeof page.locator>) => (await loc.boundingBox())!.y;
  expect(await y(line)).toBeLessThan(await y(page.locator("dl.num").first()));
});

test("ask why says what it can answer, and shows the chips, for a question about the future", async ({ page }) => {
  await page.goto("/app/runs/59");
  await page.getByLabel("Your question").fill("What will the price be next week, should I buy more?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText("I can only answer about this run's record: why this coin, what it was worth, what it cost, what you kept, when, which checks.")).toBeVisible();
  await expect(page.getByTestId("ask-try")).toBeVisible();
  await expect(page.getByRole("list", { name: "Suggested questions" }).getByRole("button")).toHaveCount(4);
  await expect(page.getByText(/From the run field/)).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`on the runs page at ${width}px each reason sits inside its own wallet group`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app/runs");
    const cards = page.locator("article", { hasText: /Sold [\d,.]+ \S+ worth \$[\d,.]+, loss booked/ });
    const n = await cards.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < Math.min(n, 4); i++) {
      const card = cards.nth(i);
      const groups = card.locator("section.wallet-group");
      const withHarvest = groups.filter({ hasText: /Sold [\d,.]+ \S+ worth/ });
      // The reason of the harvested coin is in the group that holds the harvest, and in no other group.
      const reasonsIn = async (g: ReturnType<typeof groups.nth>) => g.locator("p", { hasText: /^(Why\.|[A-Za-z0-9]+\.)\s/ }).filter({ hasText: /Explained by AI|Written from template/ }).count();
      expect(await reasonsIn(withHarvest.first())).toBeGreaterThan(0);
      const gc = await groups.count();
      for (let k = 0; k < gc; k++) {
        const g = groups.nth(k);
        if ((await g.filter({ hasText: /Sold [\d,.]+ \S+ worth/ }).count()) === 0) expect(await reasonsIn(g), `group ${k} of card ${i}`).toBe(0);
      }
    }
  });
}

test("a stored daily note is shown without 'harvested 0 times' and with skipped coins on one line", async ({ page }) => {
  await page.goto("/app/runs/86");
  const note = page.locator("section.card", { has: page.getByRole("heading", { name: "Daily note" }) });
  test.skip((await note.count()) === 0, "run 86 has no note");
  const text = await note.innerText();
  expect(text).not.toMatch(/harvested 0 times/);
  expect(text).not.toMatch(/(\w+) was skipped 18 times\. The coin is not down enough[\s\S]*\w+ was skipped 18 times\. The coin is not down enough/);
  expect(text).toMatch(/were skipped 18 times each: not down enough against your cost/);
});

test("a template reason does not repeat the sentence shown above it", async ({ page }) => {
  for (const n of [65, 66]) {
    await page.goto(`/app/runs/${n}`);
    const text = await page.locator("main").innerText();
    expect(text, `run ${n}`).not.toMatch(/bought it back in one transaction\.\s+Why\.\s+Sold the coin at a loss and bought it back in one transaction/);
    expect(text, `run ${n}`).not.toMatch(/Sold the coin at a loss and bought it back in one transaction\.[\s\S]{0,120}Sold the coin at a loss and bought it back in one transaction\./);
  }
});

for (const width of [390, 1440]) {
  test(`the budget explanation is shown once on the runs page at ${width}px, and the page stays short on a phone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app/runs");
    const body = await page.locator("main").innerText();
    const full = (body.match(/Top up only for a coin that falls again/g) ?? []).length;
    // Once in the card, plus once in the page-level note under the counters (which the owner decides on).
    const inCards = await page.locator("article").evaluateAll((els) => els.filter((e) => /Top up only for a coin that falls again/.test((e as HTMLElement).innerText)).length);
    expect(inCards).toBeLessThanOrEqual(1);
    expect(full).toBeLessThanOrEqual(2);
    if (width === 390) expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(8000);
  });
}

test("the live grant says the worst case per coin in plain words", async ({ page }) => {
  await page.goto("/app/setup");
  const grant = page.locator("section[aria-labelledby=live-grant]");
  await expect(grant).toBeVisible();
  const lines = grant.getByTestId("worst-case");
  const used = await grant.locator("[data-budget-used-up]").count();
  const rows = await grant.locator("ul > li").count();
  // A coin whose budget is used up has no worst case; every other coin says it.
  expect(await lines.count()).toBe(rows - used);
  if (rows - used > 0) await expect(lines.first()).toContainText(/^Worst case if the agent key were stolen: at most [\d,.]+ \S+( \(about \$[\d,]+\.\d\d now\))?, and you can revoke in one tap\.$/);
  await noSideScroll(page);
});

test("the empty dry-run page shows the real harvest and the three sample wallets instead of blank space", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/dry-run");
  const empty = page.getByTestId("dry-empty");
  await expect(empty).toBeVisible();
  await expect(empty.getByTestId("hero-real")).toContainText("Loss booked");
  await expect(empty.getByRole("button", { name: "Show saved result, or run live (~15 s)" })).toHaveCount(3);
  await expect(empty).toContainText("the same checks would book $");
  const box = await empty.boundingBox();
  expect(box!.height).toBeGreaterThan(300);
  await empty.getByRole("button", { name: "Show saved result, or run live (~15 s)" }).first().click();
  await expect(page.getByTestId("saved-result")).toBeVisible({ timeout: 5000 });
  await expect(page.getByTestId("dry-empty")).toHaveCount(0);
  await noSideScroll(page);
});

test("the landing menu uses the same words as the app menu for the same pages", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app");
  const appLinks = await page.getByRole("navigation", { name: "Main" }).getByRole("link").evaluateAll((els) => els.map((e) => ({ href: e.getAttribute("href"), name: e.getAttribute("aria-label") ?? e.textContent!.trim() })));
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "On this page" });
  for (const a of appLinks.filter((l) => ["/app/runs", "/app/dry-run", "/app/replay", "/app/verify"].includes(l.href!))) {
    await expect(nav.locator(`a[href="${a.href}"]`)).toHaveText(a.name);
  }
  await expect(nav.getByRole("link", { name: "Limits and safety" })).toHaveAttribute("href", "#limits");
  await expect(page.locator("footer").getByRole("link", { name: "Limits and safety" })).toBeVisible();
});

test("older days on the runs page are one line each and link to that day", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/app/runs");
  const lines = page.locator("[data-day-line]");
  expect(await lines.count()).toBeGreaterThan(0);
  await expect(lines.first()).toHaveText(/^\d{1,2} \w{3}: \d+ checks?, \d+ harvests?$/);
  const box = await lines.first().boundingBox();
  expect(box!.height).toBeLessThan(80);
  await lines.first().getByRole("link").click();
  await expect(page).toHaveURL(/\/app\/runs\?day=\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole("heading", { name: /^Every run on \d{4}-\d{2}-\d{2}$/ })).toBeVisible();
  expect(await page.locator("[data-day-line]").count()).toBe(0);
});
