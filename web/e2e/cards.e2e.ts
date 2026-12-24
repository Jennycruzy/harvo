import { expect, test } from "@playwright/test";

test("a harvest has a card page with the recorded numbers, a picture and ways to share it", async ({ page, request }) => {
  await page.goto("/h/59");
  const ticket = page.getByTestId("harvest-ticket");
  await expect(ticket).toContainText("$5.53");
  await expect(ticket).toContainText("3,840.75 real");
  await expect(ticket).toContainText("Run 59");
  await expect(ticket).not.toContainText("demo wallet");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const post = new URL((await page.getByRole("link", { name: "Post on X" }).getAttribute("href"))!);
  expect(post.searchParams.get("url")).toBe("https://useharvo.com/h/59");
  expect(post.searchParams.get("text")).toContain("$real was down 98.76%");
  for (const [name, attr] of [["og:image", "property"], ["twitter:image", "name"]]) await expect(page.locator(`meta[${attr}="${name}"]`)).toHaveAttribute("content", "https://useharvo.com/h/59/card.png");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  const png = await request.get("/h/59/card.png");
  expect(png.headers()["content-type"]).toBe("image/png");
  const bytes = await png.body();
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
  // A public page names no wallet.
  expect(await page.content()).not.toContain("6eZVgMDo36XBA3uDZXFWUYLEHKYUnLrtL5w48mxk2GqK");
});

test("copy link copies the card's address", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/h/59");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("https://useharvo.com/h/59");
});

test("a card from the demo wallet says so, and there is none for a test harvest or an unknown run", async ({ page, request }) => {
  await page.goto("/h/66-2");
  await expect(page.getByTestId("harvest-ticket")).toContainText("Harvo demo wallet");
  for (const id of ["1", "2", "59-2", "999999", "abc"]) {
    expect((await request.get(`/h/${id}`)).status(), id).toBe(404);
    expect((await request.get(`/h/${id}/card.png`)).status(), id).toBe(404);
  }
});

test("the harvests page, the run page and the home page lead to the card", async ({ page }) => {
  await page.goto("/app/runs/59");
  await expect(page.getByRole("link", { name: "Share this harvest" })).toHaveAttribute("href", "/h/59");
  await page.goto("/app/runs?f=harvested");
  await expect(page.locator('a[href="/h/104"]').first()).toBeVisible();
  await page.goto("/");
  await expect(page.locator('a[href="/h/59"]').first()).toBeAttached();
});

test("old harvests stay in the totals, the filter and their own day, however long the record is", async ({ page }) => {
  await page.goto("/app/runs");
  const main = page.locator("main");
  await expect(main).not.toContainText("None yet");
  await page.goto("/app/runs?f=harvested");
  for (const n of [59, 65, 66, 104]) await expect(page.locator(`a[href="/app/runs/${n}"]`).first(), `run ${n}`).toBeAttached();
  await page.goto("/app/runs?day=2026-12-14");
  await expect(page.locator('a[href="/app/runs/59"]').first()).toBeAttached();
});
