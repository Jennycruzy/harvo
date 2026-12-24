import { expect, test } from "@playwright/test";

test("the about page says what Harvo is, who builds it and where to find it, and the footer leads there", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: "Harvo on X" })).toHaveAttribute("href", "https://x.com/use_harvo");
  await footer.getByRole("link", { name: "About Harvo" }).click();
  await expect(page).toHaveURL(/\/about$/);
  for (const name of ["What it does", "Who builds it", "$HARVO"]) await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByTestId("token-address")).toContainText("4axr3zpW9fAcELMQrGhoTpigqQNZMgAsxkLivQT8pump");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
