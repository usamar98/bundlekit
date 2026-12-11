import { expect, test } from "@playwright/test";
import { join } from "node:path";

test("landing page, mobile navigation, examples, and pricing work", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Qualify leads\.\s*Track booked calls\./);
  await expect(page.getByRole("link", { name: "Create an assessment" }).first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  expect(overflow).toBe(false);
  if (process.env.BUNDLEKIT_SCREENSHOTS_DIR) {
    await page.screenshot({ path: join(process.env.BUNDLEKIT_SCREENSHOTS_DIR, `bundlekit-${info.project.name}.png`), animations: "disabled" });
  }

  await expect(page.getByText("Qualifies for a call")).toBeVisible();
  await page.getByLabel("Monthly enquiries").selectOption("under10");
  await page.getByRole("button", { name: "Check score" }).click();
  await expect(page.getByText("46/100")).toBeVisible();
  await expect(page.getByText("Ready for nurture")).toBeVisible();
  await page.getByRole("link", { name: "Try all six questions" }).click();
  await expect(page.getByRole("combobox")).toHaveCount(6);
  await page.getByLabel("How quickly does your team respond to a new enquiry?").selectOption("minutes");
  await page.getByRole("button", { name: "Check my results" }).click();
  await expect(page.getByText("64/100")).toBeVisible();
  await expect(page.getByText("Qualifies for a call")).toBeVisible();

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Examples" }).click();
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
