import { expect, test } from "@playwright/test";

test("account settings: rename, change password, other sessions signed out", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const email = `e2e-account-${Date.now()}@example.com`;
  const oldPassword = "Harbour-Lamp-2026";
  const newPassword = "Quiet-River-7781";

  await page.goto("/signup");
  await page.getByLabel("Full name").fill("Account Tester");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(oldPassword);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });

  // A second session on "another device".
  const other = await browser.newContext();
  const p = await other.newPage();
  await p.goto("/login?callbackUrl=/account");
  await p.getByLabel("Work email").fill(email);
  await p.getByLabel("Password", { exact: true }).fill(oldPassword);
  await p.getByRole("button", { name: "Log in" }).click();
  await expect(p.getByRole("heading", { name: "Account" })).toBeVisible({ timeout: 60_000 });

  await page.goto("/account");
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  await page.waitForLoadState("networkidle");

  await page.getByLabel("Full name").fill("Account Renamed");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Your name was saved.")).toBeVisible();

  // The current password is checked, and the new one must differ.
  await page.getByLabel("Current password").fill("Not-My-Password-1");
  await page.getByLabel("New password").fill(newPassword);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Current password is incorrect")).toBeVisible();
  await page.getByLabel("Current password").fill(oldPassword);
  await page.getByLabel("New password").fill(oldPassword);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Choose a password different from your current one")).toBeVisible();

  await page.getByLabel("New password").fill(newPassword);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed. You have been signed out on every other device.")).toBeVisible();

  // This browser stays signed in; the other one is signed out.
  await page.reload();
  await expect(page.getByLabel("Full name")).toHaveValue("Account Renamed");
  await p.goto("/account");
  await expect(p).toHaveURL(/\/login/, { timeout: 60_000 });

  // Only the new password works now.
  await p.getByLabel("Work email").fill(email);
  await p.getByLabel("Password", { exact: true }).fill(oldPassword);
  await p.getByRole("button", { name: "Log in" }).click();
  await expect(p.getByText("Incorrect email or password.")).toBeVisible();
  await p.getByLabel("Password", { exact: true }).fill(newPassword);
  await p.getByRole("button", { name: "Log in" }).click();
  await expect(p.getByRole("heading", { name: "Account" })).toBeVisible({ timeout: 60_000 });
  await other.close();
});
