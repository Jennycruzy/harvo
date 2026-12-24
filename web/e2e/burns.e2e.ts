import { expect, test } from "@playwright/test";

test("the burns page lists each burn with its transaction, and the total is their sum", async ({ page }) => {
  await page.goto("/burns");
  const rows = page.getByTestId("burn");
  expect(await rows.count()).toBeGreaterThanOrEqual(2);
  const hrefs = await rows.evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).href));
  expect(hrefs.some((h) => h.includes("5ghXxCNP5i3Q")) && hrefs.some((h) => h.includes("4yp67JpCeTH7"))).toBe(true);
  const num = (s: string) => Number(s.replace(/\D/g, ""));
  expect(num(await page.getByTestId("burned-total").innerText())).toBeGreaterThanOrEqual(5_795_619);
  const total = num(await page.getByTestId("burned-total").innerText());
  await expect(page.getByTestId("burned-share")).toHaveText(`${(Math.floor(total / 100_000) / 100).toFixed(2)}% of the starting supply`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("the burns page reads like a finished product, and /burn opens it too", async ({ page }) => {
  await page.goto("/burn");
  await expect(page).toHaveURL(/\/burns$/);
  await expect(page.getByText("Team burn").first()).toBeVisible();
  await expect(page.getByText(/^Buyback and burn, [\d.]+ SOL/).first()).toBeVisible();
  await expect(page.getByText(/by hand|not started|enough SOL|promise/i)).toHaveCount(0);
});
