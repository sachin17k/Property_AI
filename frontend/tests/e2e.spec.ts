import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1440", width: 1440, height: 900 },
];

test("full offline workflow, 390/768/1440 responsive & light/dark audit, and approval", async ({ page }) => {
  const email = `e2e_${Date.now()}@example.com`;

  // 1. Register new account
  await page.goto("/register");
  await page.fill("#full_name", "E2E Inspector");
  await page.fill("#email", email);
  await page.fill("#password", "Password123!");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/");
  await expect(page.getByRole("heading", { name: "Inspection Workspace" })).toBeVisible();

  // 2. Explore offline sample
  await page.getByRole("button", { name: /Explore sample/i }).first().click();
  await page.waitForURL("**/inspections/**");
  await expect(page.getByText("Offline Demo")).toBeVisible();
  await expect(page.getByText(/does not replace a licensed inspection/i)).toBeVisible();

  // 3. Check 390 / 768 / 1440 viewports without horizontal overflow
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    expect(hasOverflow, `Horizontal overflow at ${vp.name}`).toBe(false);
  }

  // 4. Toggle dark theme & verify class applied
  await page.setViewportSize({ width: 1440, height: 900 });
  const themeBtn = page.getByRole("button", { name: /Dark theme|Light theme/i });
  await themeBtn.click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await themeBtn.click();

  // 5. Approve & freeze snapshot
  await page.getByRole("button", { name: /Approve & Freeze Snapshot/i }).click();
  await expect(page.getByText(/Frozen Approved Snapshot/i)).toBeVisible();

  // 6. Refresh recovery
  await page.reload();
  await expect(page.getByText(/Frozen Approved Snapshot/i)).toBeVisible();

  // 7. Providers status page
  await page.goto("/providers");
  await expect(page.getByRole("heading", { name: /Providers & Integration Status/i })).toBeVisible();
  await expect(page.getByText(/Missing key/i).first()).toBeVisible();
});
