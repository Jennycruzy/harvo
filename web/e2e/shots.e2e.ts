import { test } from "@playwright/test";

// Screenshots for the README. Run with: SHOTS=1 npx playwright test e2e/shots.e2e.ts --project=desktop
test.skip(!process.env.SHOTS, "only when asked");

test("screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/");
  await page.screenshot({ path: "../docs/landing.png" });
  await page.goto("/app/setup?wallet=EccxYg7rViwYfn9EMoNu7sUaV82QGyFt6ewiQaH1GYjv");
  await page.getByText("1. Choose coins to watch").waitFor({ timeout: 60_000 });
  await page.getByRole("checkbox").first().check();
  await page.getByText("You sign one permission").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "../docs/setup.png", fullPage: true });
  await page.goto("/app/runs/1");
  await page.screenshot({ path: "../docs/run-detail.png", fullPage: true });
  await page.goto("/app/dry-run?wallet=EccxYg7rViwYfn9EMoNu7sUaV82QGyFt6ewiQaH1GYjv");
  await page.getByText("SIMULATED, NOTHING SENT").first().waitFor({ timeout: 90_000 });
  await page.screenshot({ path: "../docs/dry-run.png", fullPage: true });
});
