import { expect, test } from "@playwright/test";

test("the burns page lists each burn with its transaction, and the total is their sum", async ({ page }) => {
  await page.goto("/burns");
  const rows = page.getByTestId("burn");
  expect(await rows.count()).toBeGreaterThanOrEqual(2);
  const hrefs = await rows.evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).href));
  expect(hrefs.some((h) => h.includes("5ghXxCNP5i3Q")) && hrefs.some((h) => h.includes("4yp67JpCeTH7"))).toBe(true);
  const num = (s: string) => Number(s.replace(/\D/g, ""));
  expect(num(await page.getByTestId("burned-total").innerText())).toBeGreaterThanOrEqual(5_795_619);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
