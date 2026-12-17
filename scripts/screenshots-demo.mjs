/**
 * Takes the product screenshots used in the README and the Devpost gallery (1500×1000, 3:2):
 *
 *   AI_PROVIDER=fake npm run dev     (database seeded with `npm run db:seed`)
 *   node scripts/screenshots-demo.mjs          → docs/screenshots/*.png
 *
 * DEMO_URL overrides http://localhost:3000. The sample upload is removed afterwards.
 */
import "dotenv/config";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { chromium } from "playwright";

const BASE = process.env.DEMO_URL ?? "http://localhost:3000";
const ORG = `${BASE}/o/demo-consumer-goods`;
const OUT = path.resolve(process.argv[2] ?? "docs/screenshots");
const PASSWORD = "Demo@12345";
const SAMPLE_FILE = "greenloop-certificate-000519.png";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function cleanup() {
  const c = new pg.Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await c.connect();
  const files = `SELECT id FROM "StoredFile" WHERE "fileName" = '${SAMPLE_FILE}'`;
  await c.query(`DELETE FROM "Extraction" WHERE "fileId" IN (${files})`);
  await c.query(`DELETE FROM "StoredFileContent" WHERE "fileId" IN (${files})`);
  await c.query(`DELETE FROM "StoredFile" WHERE "fileName" = '${SAMPLE_FILE}'`);
  await c.query(`DELETE FROM "RateLimit" WHERE key LIKE 'login:%' OR key LIKE 'extract%'`);
  await c.end();
}

async function login(browser, email) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.getByLabel("Work email").fill(email);
  await p.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await p.getByRole("button", { name: "Log in" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 120_000 });
  const cookies = await ctx.cookies();
  await ctx.close();
  return cookies;
}

async function ready(page, text) {
  if (text) await page.getByText(text, { exact: typeof text === "string" }).first().waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('[aria-label="Loading"]'), null, { timeout: 120_000, polling: 200 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await wait(800);
}

async function shot(page, name, url, text) {
  if (url) await page.goto(url);
  await ready(page, text);
  await page.screenshot({ path: path.join(OUT, name) });
  console.log("saved", name);
}

/** A sample certificate image matching what the stand-in AI provider returns. */
async function sampleCertificate(browser, file) {
  const rows = [
    ["Certificate number", "EPR/KA-0177/2026/000519"],
    ["Processor registration", "PWP-KA-0177"],
    ["Category of plastic packaging", "Category II"],
    ["Type", "Recycling"],
    ["Quantity", '<s>18,000 kg</s> <span class="hand">18,500</span>'],
    ["Date of issue", "02-10-2026"],
    ["Financial year", "2026-27"],
    ["Transferred to", "Demo Consumer Goods Pvt Ltd"],
  ];
  const html = `<html><body style="margin:0;font-family:Georgia,serif;background:#fff">
    <div style="margin:28px;border:3px double #0f5a33;padding:44px 52px;height:1060px;box-sizing:border-box;position:relative">
      <div style="font:700 34px Georgia;color:#0f5a33">GreenLoop Plastics LLP</div>
      <div style="color:#555;font-size:17px;margin-top:6px">Registered Plastic Waste Processor · Bengaluru, Karnataka</div>
      <div style="font:700 26px Georgia;margin:56px 0 28px;letter-spacing:.04em">EPR CERTIFICATE — RECYCLING</div>
      <table style="width:100%;border-collapse:collapse;font-size:19px">${rows
        .map(([k, v]) => `<tr><td style="color:#555;padding:13px 0;border-bottom:1px solid #dde5df;width:46%">${k}</td><td style="font-weight:700;border-bottom:1px solid #dde5df">${v}</td></tr>`)
        .join("")}</table>
      <div style="position:absolute;bottom:40px;left:52px;color:#b33;font:700 13px Arial">SAMPLE DOCUMENT — FOR PRODUCT DEMONSTRATION ONLY</div>
    </div>
    <style>.hand{font:700 22px "Segoe Print","Comic Sans MS",cursive;color:#1d3fa8;display:inline-block;transform:rotate(-4deg)}</style>
  </body></html>`;
  const page = await browser.newPage({ viewport: { width: 850, height: 1116 } });
  await page.setContent(html);
  await page.screenshot({ path: file });
  await page.close();
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await cleanup();
  const browser = await chromium.launch();
  const samplePath = path.join(path.resolve("demo"), SAMPLE_FILE);
  await mkdir(path.dirname(samplePath), { recursive: true });
  await sampleCertificate(browser, samplePath);
  const admin = await login(browser, "admin@demo.eprflow.in");
  const consultant = await login(browser, "consultant@demo.eprflow.in");

  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1, colorScheme: "light" });
  const page = await context.newPage();
  try {
    await shot(page, "01-landing.png", BASE, null);
    await context.addCookies(admin);
    await shot(page, "02-dashboard.png", `${ORG}/dashboard`, "Compliance score");
    await shot(page, "03-impact.png", `${ORG}/impact`, "Where this year's recycling claims stand");
    await shot(page, "04-targets.png", `${ORG}/targets`, "Obligation details");

    await page.goto(`${ORG}/extractions`);
    await ready(page, "Read with AI");
    await page.getByText("EPR certificate", { exact: true }).click();
    await page.locator("#extract-file").setInputFiles(samplePath);
    await page.getByRole("button", { name: "Read with AI" }).click();
    await page.waitForURL(/\/extractions\/[a-z0-9]{10,}$/, { timeout: 120_000 });
    await ready(page, "Check before saving");
    // The stand-in AI provider's name is a dev detail; show just the document type.
    await page.evaluate(() => {
      const els = [...document.querySelectorAll("main p, main div, main span")].filter((e) => /read by fake-extractor/.test(e.textContent));
      const el = els.sort((a, b) => a.textContent.length - b.textContent.length)[0];
      if (el) el.textContent = el.textContent.replace(/\s*·\s*read by[\s\S]*$/, "");
    });
    await shot(page, "05-ai-extraction.png", null, null);

    await page.goto(`${ORG}/certificates`);
    await ready(page, "EPR certificates");
    await page.getByRole("link", { name: "EPR/MH-0412/2026/000777" }).first().click();
    await ready(page, /already been claimed elsewhere on EPRFlow/);
    await page.getByText(/already been claimed elsewhere on EPRFlow/).first().scrollIntoViewIfNeeded();
    await shot(page, "06-fraud-check.png", null, null);

    await shot(page, "07-reports.png", `${ORG}/reports`, "CPCB annual return");
    await shot(page, "08-calendar.png", `${ORG}/calendar`, "Compliance calendar");
    await shot(page, "09-recyclers.png", `${ORG}/recyclers`, null);

    await context.clearCookies();
    await context.addCookies(consultant);
    await shot(page, "10-consultant.png", `${BASE}/consultant`, "All clients");
  } finally {
    await browser.close();
    await cleanup();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
