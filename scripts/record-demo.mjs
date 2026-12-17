/**
 * Records the EPRFlow demo film with Playwright: the waste problem → each feature → impact,
 * with chapter cards, a caption bar, a visible cursor, and scene lengths that follow the
 * narration. No login screens: sessions are created off-camera and swapped in as cookies.
 *
 *   1. node scripts/narrate-demo.mjs     (optional) Edge neural voice → demo/narration/
 *   2. npm run build && npm start        database seeded with `npm run db:seed`, AI_PROVIDER=fake
 *   3. node scripts/record-demo.mjs      → demo/eprflow-demo.webm + demo/timeline.json
 *   4. node scripts/render-demo.mjs      → docs/eprflow-demo.mp4 (cuts, narration, music)
 *
 * Without narration the scenes use their minimum lengths (about 2 minutes). The sample upload
 * and report download are removed afterwards, so no demo data changes.
 */
import "dotenv/config";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { chromium } from "playwright";

const BASE = process.env.DEMO_URL ?? "http://localhost:3000";
const ORG = `${BASE}/o/demo-consumer-goods`;
const OUT = path.resolve("demo");
const SIZE = { width: 1440, height: 900 };
const PASSWORD = "Demo@12345";

// ── Overlay: caption bar, chapter chip, visible cursor and full-screen cards ─────────
const OVERLAY = () => {
  if (window !== window.top) return; // not inside the document preview frame
  const install = () => {
    if (document.getElementById("__demo_caption")) return;
    const style = document.createElement("style");
    style.textContent = `
      #__demo_caption{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;
        max-width:960px;padding:14px 24px;border-radius:14px;background:rgba(10,30,18,.9);color:#fff;
        font:500 18px/1.45 system-ui,Segoe UI,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25);
        transition:opacity .25s;pointer-events:none}
      #__demo_caption b{display:block;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#7ee2a0;margin-bottom:2px}
      #__demo_caption:empty{opacity:0}
      #__demo_chapter{position:fixed;top:13px;left:50%;transform:translateX(-50%);z-index:2147483645;
        padding:6px 14px;border-radius:999px;background:rgba(10,30,18,.85);color:#dff7e6;
        font:600 12px/1 system-ui,Segoe UI,sans-serif;letter-spacing:.08em;text-transform:uppercase;pointer-events:none;transition:opacity .25s}
      #__demo_chapter:empty{opacity:0}
      #__demo_chapter i{font-style:normal;color:#7ee2a0;margin-right:8px}
      nextjs-portal{display:none!important}
      #__demo_cursor{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
        background:rgba(34,197,94,.35);border:2px solid #16a34a;pointer-events:none;transition:transform .12s}
      #__demo_cursor.down{transform:scale(.7);background:rgba(34,197,94,.7)}
      #__demo_card{position:fixed;inset:0;z-index:2147483646;display:flex;flex-direction:column;align-items:center;
        justify-content:center;gap:18px;background:radial-gradient(circle at 30% 20%,#1f6f43,#0b2416 70%);color:#fff;
        font-family:system-ui,Segoe UI,sans-serif;text-align:center;transition:opacity .4s;padding:0 80px}
      #__demo_card h1{font-size:60px;margin:0;font-weight:700;letter-spacing:-.02em;line-height:1.1}
      #__demo_card h1.xl{font-size:76px}
      #__demo_card p{font-size:24px;margin:0;opacity:.88;max-width:960px;line-height:1.45}
      #__demo_card small{font-size:15px;opacity:.65;letter-spacing:.14em;text-transform:uppercase}
      #__demo_card ul{list-style:none;padding:0;margin:8px 0 0;display:grid;gap:12px;font-size:22px;text-align:left}
      #__demo_card li::before{content:"→ ";color:#7ee2a0}
      #__demo_card .stat{font-size:120px;font-weight:800;letter-spacing:-.04em;line-height:1;color:#7ee2a0}
      #__demo_card .mono{font-family:ui-monospace,Consolas,monospace;font-size:20px;opacity:.75}`;
    document.head.appendChild(style);
    const add = (id) => {
      const el = document.createElement("div");
      el.id = id;
      const saved = sessionStorage.getItem(id);
      if (saved) el.innerHTML = saved;
      document.body.appendChild(el);
      return el;
    };
    add("__demo_caption");
    add("__demo_chapter");
    const cur = document.createElement("div");
    cur.id = "__demo_cursor";
    const pos = sessionStorage.getItem("__demo_cursor")?.split(",");
    if (pos) Object.assign(cur.style, { left: pos[0] + "px", top: pos[1] + "px" });
    document.body.appendChild(cur);
    addEventListener("mousemove", (e) => {
      cur.style.left = e.clientX + "px";
      cur.style.top = e.clientY + "px";
      sessionStorage.setItem("__demo_cursor", `${e.clientX},${e.clientY}`);
    });
    addEventListener("mousedown", () => cur.classList.add("down"));
    addEventListener("mouseup", () => cur.classList.remove("down"));
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", install);
  else install();
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Timeline: loading gaps are cut out; scenes are placed on the final (cut) timeline ───
let recordingStart = 0;
const cuts = [];
let cutTotal = 0;
const now = () => (Date.now() - recordingStart) / 1000; // raw recording seconds
const finalTime = () => now() - cutTotal; // seconds on the final timeline
async function cutWhile(fn) {
  const from = now() + 0.15;
  await fn();
  const to = now() - 0.1;
  if (to > from) {
    cuts.push([from, to]);
    cutTotal += to - from;
  }
}

let narration = {};
const scenes = [];
let current = null;

/** Starts a narrated scene: records where it begins on the final timeline and shows the chapter chip. */
async function scene(page, name, number, label) {
  current = { name, start: Math.max(0, finalTime()) };
  scenes.push(current);
  await setOverlay(page, "__demo_chapter", label ? `<i>${number}</i>${label}` : "");
}

/** Holds the current scene until its narration has finished (plus a breath), and at least `minMs`. */
async function hold(minMs = 0) {
  const spoken = narration[current.name] ?? 0;
  const needed = Math.max(minMs, (spoken + 0.7) * 1000 - (finalTime() - current.start) * 1000);
  if (needed > 0) await wait(needed);
}

async function setOverlay(page, id, html) {
  await page.evaluate(
    ([id, h]) => {
      sessionStorage.setItem(id, h);
      const el = document.getElementById(id);
      if (el) el.innerHTML = h;
    },
    [id, html],
  );
}

async function caption(page, title, text, holdMs = 3000) {
  await setOverlay(page, "__demo_caption", title ? `<b>${title}</b>${text}` : text || "");
  await wait(holdMs);
}

async function showCard(page, html) {
  await page.evaluate((h) => {
    document.getElementById("__demo_card")?.remove();
    const card = document.createElement("div");
    card.id = "__demo_card";
    card.innerHTML = h;
    document.body.appendChild(card);
    document.getElementById("__demo_cursor")?.style.setProperty("display", "none");
  }, html);
}

async function hideCard(page) {
  await page.evaluate(() => {
    const c = document.getElementById("__demo_card");
    if (c) c.style.opacity = "0";
  });
  await wait(450);
  await page.evaluate(() => {
    document.getElementById("__demo_card")?.remove();
    document.getElementById("__demo_cursor")?.style.removeProperty("display");
  });
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.locator('[aria-label="Loading"]').waitFor({ state: "detached", timeout: 20_000 }).catch(() => {});
}

async function moveTo(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 16 });
  await wait(200);
}

async function click(page, locator, pause = 400) {
  await moveTo(page, locator);
  await locator.click();
  await settle(page);
  await wait(pause);
}

async function go(page, url, readyText) {
  await cutWhile(async () => {
    await page.goto(url);
    await ready(page, readyText);
  });
}

/** Waits for content that only exists once the page has fully streamed in. */
async function ready(page, text) {
  if (text) await page.getByText(text, { exact: typeof text === "string" }).first().waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector('[aria-label="Loading"]'), null, { timeout: 60_000, polling: 200 });
  await settle(page);
  await wait(250);
}

/** Clicks a sidebar link and waits for the destination page's content (the wait is cut out). */
async function nav(page, name, readyText) {
  await caption(page, "", "", 0);
  const link = page.getByRole("link", { name, exact: typeof name === "string" }).first();
  await moveTo(page, link);
  await link.click();
  await cutWhile(() => ready(page, readyText));
}

async function smoothScroll(page, dy, steps = 12) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await wait(40);
  }
  await wait(300);
}

/** Logs in off-camera and returns the session cookies. */
async function sessionCookies(browser, email) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.getByLabel("Work email").fill(email);
  await p.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await p.getByRole("button", { name: "Log in" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 90_000 });
  const cookies = await ctx.cookies();
  await ctx.close();
  return cookies;
}

async function switchSession(context, cookies) {
  await context.clearCookies();
  await context.addCookies(cookies);
}

async function warmUp(cookies) {
  const header = { cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  for (const r of ["/dashboard", "/targets", "/alerts", "/extractions", "/certificates", "/impact", "/reports", "/calendar", "/audit-log"]) {
    await fetch(ORG + r, { headers: header }).catch(() => {});
  }
}

const SAMPLE_FILE = "greenloop-certificate-000519.png";

/** Removes everything the recording created: the sample upload, downloaded-report records and their audit entries. */
async function cleanup(since) {
  const client = new pg.Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await client.connect();
  const files = `SELECT id FROM "StoredFile" WHERE "fileName" = '${SAMPLE_FILE}'`;
  await client.query(`DELETE FROM "Extraction" WHERE "fileId" IN (${files})`);
  await client.query(`DELETE FROM "StoredFileContent" WHERE "fileId" IN (${files})`);
  await client.query(`DELETE FROM "StoredFile" WHERE "fileName" = '${SAMPLE_FILE}'`);
  if (since) {
    const org = `SELECT id FROM "Organization" WHERE slug = 'demo-consumer-goods'`;
    await client.query(`DELETE FROM "Report" WHERE "createdAt" >= $1 AND "organizationId" IN (${org})`, [since]);
    await client.query(`DELETE FROM "AuditLog" WHERE "createdAt" >= $1 AND "organizationId" IN (${org})`, [since]);
  }
  await client.query(`DELETE FROM "RateLimit" WHERE key LIKE 'login:%' OR key LIKE 'extract%' OR key LIKE 'report%'`);
  await client.end();
}

/** A sample certificate image matching what the fake AI provider returns (an image, because headless Chromium cannot preview PDFs). */
async function sampleCertificate(browser, file) {
  const rows = [
    ["Certificate number", "EPR/KA-0177/2026/000519"],
    ["Processor registration", "PWP-KA-0177"],
    ["Category of plastic packaging", "Category II"],
    ["Type", "Recycling"],
    ["Quantity", '<s>18,000 kg</s> <span class="hand">18,500</span>'],
    ["Date of issue", "02-10-2026"],
    ["Date of transfer", "&nbsp;"],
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
      <div style="position:absolute;bottom:150px;left:52px;border-top:1px solid #555;width:240px;padding-top:8px;color:#555">Authorised signatory</div>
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
  // Never hang: give up if a run takes far longer than a normal recording.
  setTimeout(() => {
    console.error("Recording timed out");
    process.exit(1);
  }, 10 * 60_000).unref();
  narration = await readFile(path.join(OUT, "narration.json"), "utf8")
    .then((s) => JSON.parse(s).durations)
    .catch(() => ({}));
  const narrated = Object.keys(narration).length > 0;
  const videoFile = path.join(OUT, "eprflow-demo.webm");
  await rm(videoFile, { force: true });
  await rm(path.join(OUT, "timeline.json"), { force: true });
  await mkdir(OUT, { recursive: true });
  const samplePath = path.join(OUT, SAMPLE_FILE);
  await cleanup();

  const browser = await chromium.launch();
  await sampleCertificate(browser, samplePath);
  console.log(`Creating sessions… (${narrated ? "narrated" : "no narration"})`);
  const admin = await sessionCookies(browser, "admin@demo.eprflow.in");
  const consultant = await sessionCookies(browser, "consultant@demo.eprflow.in");
  await warmUp(admin);
  const since = new Date();

  const context = await browser.newContext({ viewport: SIZE, colorScheme: "light", recordVideo: { dir: OUT, size: SIZE }, acceptDownloads: true });
  await context.addInitScript(OVERLAY);
  await switchSession(context, admin);
  const page = await context.newPage();
  recordingStart = Date.now(); // the video timeline starts with the page
  page.on("dialog", (d) => d.accept());
  const part = (name, share) => (narration[name] ? narration[name] * 1000 * share : 0);

  try {
    console.log("1. The problem", now().toFixed(1));
    // ── 1. The hook ───────────────────────────────────────────────────────
    await page.goto(`${ORG}/dashboard`);
    await ready(page, "Compliance score");
    await showCard(page, `<small>Rethinking waste · India's EPR</small><h1>Producers must pay to recycle<br/>what they sell — and prove it</h1><p>Plastic packaging, e-waste and batteries. The proof is a certificate from a recycler.</p>`);
    cuts.push([0, now()]); // everything before the first card is loading
    cutTotal = now();
    await scene(page, "hook", "", "");
    await wait(Math.max(4500, part("hook", 0.42)));
    await showCard(page, `<small>CPCB audits, 2024</small><div class="stat">6,00,000</div><h1>fake certificates at four recyclers</h1><p>One unit that was not even operating had "recycled" 3.48 lakh tonnes on paper.</p>`);
    await wait(Math.max(4000, part("hook", 0.3)));
    await showCard(page, `<small>The problem</small><h1 class="xl">Recycling you can't verify<br/>is just a story</h1>`);
    await hold(3500);

    // ── 2. The name ───────────────────────────────────────────────────────
    await scene(page, "name", "", "");
    await showCard(page, `<small>EPRFlow</small><h1 class="xl">Proof that what you sell<br/>actually gets recycled</h1><p>Open source · built for India's producers, recyclers and regulators</p>`);
    await hold(3500);
    await hideCard(page);

    console.log("2. Dashboard", now().toFixed(1));
    // ── 3. Dashboard ──────────────────────────────────────────────────────
    await scene(page, "dashboard", "01", "Dashboard");
    await caption(page, "Know where you stand", "Compliance score, remaining obligation and Environmental Compensation risk — live.", Math.max(3800, part("dashboard", 0.4)));
    const strip = page.getByRole("link", { name: /Waste impact · FY/ }).first();
    await moveTo(page, strip).catch(() => {});
    await caption(page, "The strip that matters", "Placed on market · verifiably recycled · held back by checks · still unproven.", Math.max(3000, part("dashboard", 0.3)));
    await smoothScroll(page, 380);
    const bars = page.locator(".recharts-bar-rectangle");
    if ((await bars.count()) > 4) {
      for (const i of [4, 10]) {
        await moveTo(page, bars.nth(Math.min(i, (await bars.count()) - 1)));
        await wait(600);
      }
    }
    await hold(1500);
    await smoothScroll(page, -380);

    console.log("3. Targets", now().toFixed(1));
    // ── 4. Targets ────────────────────────────────────────────────────────
    await nav(page, "Targets", "Obligation details");
    await scene(page, "targets", "02", "Targets");
    await caption(page, "Computed, not typed", "Targets from your own sales data and the regulation rule in force — shortfall and EC risk shown.", Math.max(3600, part("targets", 0.45)));
    await smoothScroll(page, 520);
    await caption(page, "Every number has a rule version", "A new CPCB notification is a data update, never a software release.", 2500);
    await hold(1500);

    console.log("4. AI extraction", now().toFixed(1));
    // ── 5. AI extraction ──────────────────────────────────────────────────
    await nav(page, "AI extraction", "Read with AI");
    await scene(page, "extraction", "03", "AI document reading");
    await caption(page, "No more typing", "Upload a certificate or a photo of an invoice — AI reads it for you.", 1500);
    await click(page, page.getByText("EPR certificate", { exact: true }), 300);
    await moveTo(page, page.locator("label[for=extract-file]").first()).catch(() => {});
    await page.locator("#extract-file").setInputFiles(samplePath);
    await wait(900);
    const read = page.getByRole("button", { name: "Read with AI" });
    await moveTo(page, read);
    await read.click();
    await cutWhile(async () => {
      await page.waitForURL(/\/extractions\/[a-z0-9]{10,}$/, { timeout: 90_000 });
      await ready(page, "Check before saving");
      // The stand-in provider's name is a development detail; show just the document type.
      await page.evaluate(() => {
        const els = [...document.querySelectorAll("main p, main div, main span")].filter((e) => /read by fake-extractor/.test(e.textContent ?? ""));
        const el = els.sort((a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0))[0];
        if (el) el.textContent = (el.textContent ?? "").replace(/\s*·\s*read by[\s\S]*$/, "");
      });
    });
    await caption(page, "Side-by-side review", "The document on the left, the values read from it on the right — nothing is saved until a person checks it.", 4200);
    await moveTo(page, page.getByText(/Low confidence/).first());
    await caption(page, "It tells you what to double-check", "Low-confidence fields and hand-written corrections are highlighted first.", 3500);
    await moveTo(page, page.getByRole("button", { name: "Save draft" }));
    await hold(1200);

    console.log("5. Fraud checks", now().toFixed(1));
    // ── 6. Fraud checks ───────────────────────────────────────────────────
    await nav(page, "Certificates", "EPR certificates");
    await scene(page, "fraud", "04", "Fraud checks");
    await caption(page, "Every certificate checked", "Duplicates across companies, unverified or over-capacity recyclers, identical files, impossible dates, outlier prices.", Math.max(3400, part("fraud", 0.42)));
    await caption(page, "", "", 0);
    const flagged = page.getByRole("link", { name: "EPR/MH-0412/2026/000777" }).first();
    await moveTo(page, flagged);
    await flagged.click();
    await cutWhile(() => ready(page, /already been claimed elsewhere on EPRFlow/));
    await moveTo(page, page.getByText(/already been claimed elsewhere on EPRFlow/).first());
    await caption(page, "Double-sold certificate caught", "This number was already claimed by another company — without revealing who.", 3800);
    await moveTo(page, page.getByRole("button", { name: "Approve" }));
    await caption(page, "Approval blocked", "It can't count towards the target until the flag is resolved — no fake credits, no penalties.", 2500);
    await hold(1000);

    console.log("6. Waste impact", now().toFixed(1));
    // ── 7. Waste impact ───────────────────────────────────────────────────
    await nav(page, "Waste impact", "Where this year's recycling claims stand");
    await scene(page, "impact", "05", "Waste impact");
    await caption(page, "Impact in tonnes, not paperwork", "What went out, what came back verifiably recycled, and what the checks held back.", Math.max(5000, part("impact", 0.45)));
    await smoothScroll(page, 440);
    await caption(page, "Held-back tonnes are never counted", "Double-sold and over-capacity certificates would otherwise reach CPCB as recycling that never happened.", Math.max(4500, part("impact", 0.3)));
    await smoothScroll(page, 520);
    await caption(page, "Every figure is defined, none is estimated", "Per category, per waste stream, for any financial year.", 2500);
    await hold(1000);
    await smoothScroll(page, -960);

    console.log("7. Reports", now().toFixed(1));
    // ── 8. Reports ────────────────────────────────────────────────────────
    await nav(page, "Reports", "CPCB annual return");
    await scene(page, "reports", "06", "CPCB return");
    await caption(page, "CPCB return in one click", "Annual return, obligation summary and registers — Excel or PDF, straight from verified data.", 1800);
    const annual = page.locator("[data-slot=card]").filter({ hasText: "CPCB annual return" }).first();
    const xlsx = annual.getByRole("button", { name: /^XLSX/ }).first();
    await moveTo(page, xlsx);
    const download = page.waitForEvent("download", { timeout: 60_000 }).catch(() => null);
    await xlsx.click();
    await cutWhile(async () => {
      await download;
      await page.getByText(/^Downloaded /).first().waitFor({ timeout: 30_000 }).catch(() => {});
    });
    await hold(2500);

    console.log("8. Calendar + audit", now().toFixed(1));
    // ── 9. Calendar and audit log ─────────────────────────────────────────
    await nav(page, "Calendar", "Compliance calendar");
    await scene(page, "calendar", "07", "Deadlines & audit");
    await caption(page, "Never miss a deadline", "Every filing date on one calendar, with email reminders 30, 7 and 1 day before.", Math.max(2800, part("calendar", 0.5)));
    await nav(page, "Audit log", "Every change in this organization, who made it and when.");
    await caption(page, "Audit-ready", "Every change logged with who, when and from where — exportable for auditors.", 2200);
    await hold(800);

    console.log("9. Consultants", now().toFixed(1));
    // ── 10. Consultants ───────────────────────────────────────────────────
    await caption(page, "", "", 0);
    await switchSession(context, consultant);
    await go(page, `${BASE}/consultant`, "All clients");
    await scene(page, "consultant", "08", "Consultant view");
    await caption(page, "Built for consultants too", "Every client company's score, risk and next deadline on one screen — riskiest first.", 2500);
    await moveTo(page, page.getByRole("link", { name: /GreenPack/ }).first()).catch(() => {});
    await hold(2000);
    await caption(page, "", "", 0);
    await setOverlay(page, "__demo_chapter", "");

    console.log("10. Stack + close", now().toFixed(1));
    // ── 11. The stack ─────────────────────────────────────────────────────
    await scene(page, "stack", "", "");
    await showCard(
      page,
      `<small>The stack</small><h1>Built to ship</h1>
       <ul><li>Next.js 16 · TypeScript · Tailwind · shadcn/ui</li>
       <li>Postgres on Neon · Prisma 7 · Auth.js · Zod on every input</li>
       <li>Pure, unit-tested domain layer: targets, fraud checks, impact</li>
       <li>Gemini or Claude read documents — people approve</li>
       <li>Vercel · Vercel Cron · private Blob storage · 170+ tests</li></ul>`,
    );
    await hold(6500);

    // ── 12. Close ─────────────────────────────────────────────────────────
    await scene(page, "close", "", "");
    await showCard(page, `<small>EPRFlow</small><h1 class="xl">Recycling you can prove</h1><p class="mono">github.com/sanjaysaini383/EPR-Flow</p>`);
    await hold(4500);
    cuts.push([now(), 9999]); // nothing after the closing card
  } finally {
    const end = finalTime();
    const video = page.video();
    await context.close();
    await browser.close();
    if (video) await rename(await video.path(), videoFile);
    // ffmpeg filter that drops the loading gaps, e.g. -vf "$(cat demo/cuts.txt)"
    const drop = cuts.map(([a, b]) => `between(t,${a.toFixed(2)},${b.toFixed(2)})`).join("+");
    await writeFile(path.join(OUT, "cuts.txt"), `select='not(${drop})',setpts=N/25/TB`);
    await writeFile(path.join(OUT, "timeline.json"), JSON.stringify({ cuts, scenes: scenes.map((s) => ({ name: s.name, start: Math.round(s.start * 100) / 100 })), end: Math.round(end * 100) / 100 }, null, 2));
    await cleanup(since);
  }
  console.log(`Saved ${videoFile} — ${finalTime().toFixed(0)}s after cutting ${cuts.length} loading gaps → demo/timeline.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
