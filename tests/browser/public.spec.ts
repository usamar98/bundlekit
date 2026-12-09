import { expect, test } from "@playwright/test";
import { join } from "node:path";

test("landing page, mobile navigation, examples, and pricing work", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Turn your existing content into a complete lead magnet campaign.");
  await expect(page.getByRole("link", { name: "Create My Campaign" }).first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  expect(overflow).toBe(false);
  if (process.env.BUNDLEKIT_SCREENSHOTS_DIR) {
    await page.screenshot({ path: join(process.env.BUNDLEKIT_SCREENSHOTS_DIR, `bundlekit-${info.project.name}.png`), animations: "disabled" });
  }
  await page.getByRole("link", { name: "Explore Example Campaigns" }).click();
  await expect(page.getByRole("heading", { name: "Take a look inside a campaign." })).toBeVisible();
  await page.getByRole("link", { name: "The Client Onboarding Playbook", exact: true }).click();
  await expect(page.frameLocator("iframe").getByRole("heading", { name: "Make your plan actionable" })).toBeVisible();
  const download = await page.request.get("/examples/agency.pdf");
  expect(download.ok()).toBe(true);
  expect((await download.body()).toString("ascii", 0, 5)).toBe("%PDF-");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Pricing" }).click();
  await expect(page.getByRole("heading", { name: "Professional", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Choose Professional" }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await expect(page.getByRole("checkbox")).toBeVisible();
});

test("anonymous visitors cannot open the studio or a private download", async ({ page }) => {
  await page.goto("/studio");
  await expect(page).toHaveURL(/\/login\?next=/);
  const response = await page.request.get("/api/downloads/12345678-1234-4123-8123-123456789012");
  expect(response.status()).toBe(404);
});
