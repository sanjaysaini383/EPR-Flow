import { expect, test } from "@playwright/test";
import { createE2eCompany, DEMO_ORG, DEMO_PASSWORD, login } from "./helpers";

test.describe("plan and usage", () => {
  test("every member sees usage; only admins get the plan-change link", async ({ page }) => {
    await login(page, "viewer@demo.eprflow.in");
    await page.getByRole("link", { name: "Plan & usage" }).click();
    await expect(page.getByRole("heading", { name: "Plan & usage" })).toBeVisible();
    await expect(page.getByText("Team members", { exact: true })).toBeVisible();
    await expect(page.getByText("AI extractions this FY", { exact: true })).toBeVisible();
    await expect(page.getByText("Ask an admin of this organization to request a change.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ask for a plan change" })).toHaveCount(0);

    await page.context().clearCookies();
    await login(page, "admin@demo.eprflow.in");
    await page.goto(`/o/${DEMO_ORG}/settings/plan`);
    await expect(page.getByRole("link", { name: "Ask for a plan change" })).toHaveAttribute("href", /^mailto:sales@eprflow\.in/);
  });

  test("a platform admin sets a company's plan and the company's audit log records it", async ({ page }) => {
    const company = await createE2eCompany("Plan");

    await page.goto("/login");
    await page.getByLabel("Work email").fill("ops@eprflow.in");
    await page.getByLabel("Password", { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL(/\/admin\/rules/);
    await page.getByRole("link", { name: "Organizations" }).click();
    await page.getByRole("combobox", { name: `Plan for ${company.name}` }).click();
    await page.getByRole("option", { name: "Enterprise" }).click();
    await expect(page.getByText("Plan changed to Enterprise.")).toBeVisible();

    await page.context().clearCookies();
    await login(page, company.email, company.password);
    await page.goto(`/o/${company.slug}/settings/plan`);
    await expect(page.getByText("Enterprise plan")).toBeVisible();
    await expect(page.getByText("Unlimited").first()).toBeVisible();
    await page.goto(`/o/${company.slug}/audit-log`);
    await expect(page.getByText("organization.plan_change")).toBeVisible();
  });
});
