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
 * Creates a throwaway company straight in the database, for tests that must not touch the
 * demo companies: an Admin plus one user per extra role, all `e2e-…@example.com` (the global
 * teardown removes them and every organisation they belong to). Everyone shares one password.
 */
export async function createE2eCompany(label: string, extraRoles: string[] = []) {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const key = label.toLowerCase();
  const id = `e2eo${stamp}`;
  const password = "Harbour-Lamp-2026";
  const people = ["ADMIN", ...extraRoles].map((role, i) => ({
    id: `e2eu${stamp}${i}`,
    role,
    email: i === 0 ? `e2e-${key}-${stamp}@example.com` : `e2e-${key}-${stamp}-${role.toLowerCase()}@example.com`,
  }));
  const company = { id, name: `E2E ${label} ${stamp}`, slug: `e2e-${key}-${stamp}`, email: people[0].email, password, members: people.slice(1) };

  const client = new Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO "Organization" (id, slug, name, "entityTypes", "headOfficeState", "onboardingCompletedAt", "updatedAt") VALUES ($1, $2, $3, '{BRAND_OWNER}', 'KA', now(), now())`,
      [id, company.slug, company.name],
    );
    const passwordHash = await hash(password);
    for (const person of people) {
      await client.query(`INSERT INTO "User" (id, name, email, "passwordHash", "updatedAt") VALUES ($1, $2, $3, $4, now())`, [
        person.id,
        `E2E ${label} ${person.role}`,
        person.email,
        passwordHash,
      ]);
      await client.query(`INSERT INTO "Membership" (id, "organizationId", "userId", role) VALUES ($1, $2, $3, $4)`, [`m${person.id}`, id, person.id, person.role]);
    }
  } finally {
    await client.end();
  }
  return company;
}

/** Runs one query against the dev database (for checks the UI cannot show). */
export async function queryDb<T>(sql: string, values: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows as T[];
  } finally {
    await client.end();
  }
}
