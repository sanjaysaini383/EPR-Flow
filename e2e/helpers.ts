import "dotenv/config";
import { hash } from "@node-rs/argon2";
import { expect, type Page } from "@playwright/test";
import { Client } from "pg";

export const DEMO_PASSWORD = "Demo@12345";
export const DEMO_ORG = "demo-consumer-goods";

export async function login(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/o\/[^/]+\/dashboard/);
}

/** Builds a GSTIN with a valid check digit (same algorithm as src/lib/domain/gstin.ts). */
export function makeGstin(stateGst: string, pan: string) {
  const charset = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const first14 = `${stateGst}${pan}1Z`;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = charset.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return first14 + charset[(36 - (sum % 36)) % 36];
}

/**
 * Creates a throwaway company with one Admin (`e2e-…@example.com`, removed by the global
 * teardown) straight in the database, for tests that must not touch the demo companies.
 */
export async function createE2eCompany(label: string) {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const company = { name: `E2E ${label} ${stamp}`, slug: `e2e-${label.toLowerCase()}-${stamp}`, email: `e2e-${label.toLowerCase()}-${stamp}@example.com`, password: "Harbour-Lamp-2026" };
  const client = new Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(`INSERT INTO "User" (id, name, email, "passwordHash", "updatedAt") VALUES ($1, $2, $3, $4, now())`, [
      `e2eu${stamp}`,
      `E2E ${label} Admin`,
      company.email,
      await hash(company.password),
    ]);
    await client.query(
      `INSERT INTO "Organization" (id, slug, name, "entityTypes", "headOfficeState", "onboardingCompletedAt", "updatedAt") VALUES ($1, $2, $3, '{BRAND_OWNER}', 'KA', now(), now())`,
      [`e2eo${stamp}`, company.slug, company.name],
    );
    await client.query(`INSERT INTO "Membership" (id, "organizationId", "userId", role) VALUES ($1, $2, $3, 'ADMIN')`, [`e2em${stamp}`, `e2eo${stamp}`, `e2eu${stamp}`]);
  } finally {
    await client.end();
  }
  return company;
}
