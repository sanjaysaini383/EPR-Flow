import { expect, test } from "@playwright/test";
import { DEMO_ORG, login } from "./helpers";

const BASE = `/o/${DEMO_ORG}`;

test.describe("waste impact", () => {
  test("impact page shows verified, held and unproven tonnes per category", async ({ page }) => {
    await login(page, "compliance@demo.eprflow.in");
    await page.goto(`${BASE}/impact`);
    await expect(page.getByRole("heading", { name: "Waste impact" })).toBeVisible();
    for (const label of ["Verifiably recycled", "Placed on market", "Held back by checks", "Still unproven"]) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText("Where this year's recycling claims stand")).toBeVisible();

    // The seeded double-sold certificate (EPR/MH-0412/2026/000777) is held back, so the checks card lists it.
    await expect(page.getByText("Certificate number already claimed by another company")).toBeVisible();

    const table = page.getByRole("table").filter({ hasText: "Still unproven" });
    // Each category cell also carries the stream name ("Category I Plastic packaging").
    for (const cat of ["Category I", "Category II", "Category III"]) {
      await expect(table.getByRole("cell", { name: new RegExp(`^${cat} `) })).toBeVisible();
    }
    await expect(page.getByText("How impact is measured")).toBeVisible();

    await page.getByRole("combobox", { name: "Financial year" }).click();
    await page.getByRole("option", { name: "FY 2025-26" }).click();
    await expect(page).toHaveURL(/fy=2025-26/);
    await expect(page.getByRole("heading", { name: "Waste impact" })).toBeVisible();
  });

  test("dashboard links to the impact page through the impact strip", async ({ page }) => {
    await login(page, "viewer@demo.eprflow.in");
    await page.getByRole("link", { name: /Waste impact · FY/ }).click();
    await expect(page).toHaveURL(/\/impact$/);
    await expect(page.getByRole("heading", { name: "Waste impact" })).toBeVisible();
  });
});
