import { expect, test } from "@playwright/test";
import { createE2eCompany, login, queryDb } from "./helpers";

test.describe("leaving and deleting an organization", () => {
  test("the only admin cannot leave; another member can, and loses access", async ({ page }) => {
    const company = await createE2eCompany("Leave", ["VIEWER"]);

    await login(page, company.email, company.password);
    await page.goto(`/o/${company.slug}/settings`);
    await expect(page.getByText("You are the only admin: make another member an admin first.")).toBeVisible();
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await page.getByRole("button", { name: "Leave organization" }).click();
    await expect(page.getByText("You are the only admin. Make another member an admin first, or delete the organization.")).toBeVisible();

    await page.context().clearCookies();
    await login(page, company.members[0].email, company.password);
    await page.goto(`/o/${company.slug}/settings`);
    // Viewers can leave but never delete.
    await expect(page.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await page.getByRole("button", { name: "Leave organization" }).click();
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });

    await page.goto(`/o/${company.slug}/dashboard`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    const log = await queryDb(`SELECT 1 FROM "AuditLog" WHERE "organizationId" = $1 AND action = 'member.leave'`, [company.id]);
    expect(log).toHaveLength(1);
  });

  test("an admin deletes the organization after typing its name; every member loses access", async ({ page, browser }) => {
    const company = await createE2eCompany("Delete", ["COMPLIANCE_MANAGER"]);

    await login(page, company.email, company.password);
    await page.goto(`/o/${company.slug}/settings`);
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const confirm = page.getByRole("button", { name: "Delete organization" });
    await expect(confirm).toBeDisabled();
    await page.getByLabel(`Type “${company.name}” to confirm`).fill("something else");
    await expect(confirm).toBeDisabled();
    await page.getByLabel(`Type “${company.name}” to confirm`).fill(company.name);
    await confirm.click();
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });

    await page.goto(`/o/${company.slug}/dashboard`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

    const other = await browser.newContext();
    const p = await other.newPage();
    await p.goto("/login");
    await p.getByLabel("Work email").fill(company.members[0].email);
    await p.getByLabel("Password", { exact: true }).fill(company.password);
    await p.getByRole("button", { name: "Log in" }).click();
    await expect(p).toHaveURL(/\/onboarding/, { timeout: 60_000 });
    await other.close();

    // Soft-deleted: the record is kept for audit and a possible restore.
    const [row] = await queryDb<{ deleted: boolean }>(`SELECT "deletedAt" IS NOT NULL AS deleted FROM "Organization" WHERE id = $1`, [company.id]);
    expect(row.deleted).toBe(true);
  });
});
