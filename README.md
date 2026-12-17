# EPRFlow

**Proof that the plastic, electronics and batteries you sell actually get recycled.**

India's Extended Producer Responsibility (EPR) rules make every producer, importer and brand owner responsible for the packaging, e-waste and batteries they put on the market: each year they must take back and recycle a share of it, by buying certificates from registered recyclers, and file the result with the Central Pollution Control Board (CPCB). The mechanism leaks. Targets are worked out by hand in spreadsheets, certificates are re-typed from PDFs, and CPCB audits in 2024 found about 6 lakh fake EPR certificates at just four recyclers; one Karnataka unit that was not even operating had "recycled" 3.48 lakh tonnes on paper ([CPCB report to the National Green Tribunal](https://www.greentribunal.gov.in/sites/default/files/news_updates/COMPLIANCE%20REPORT%20BY%20CPCB%20IN%20OA%20NO.%20993%20of%202024%20News%20Item%20titled%20PACKAGEWhere%20has%20the%20plastic%20wastedisappeared%20appearing%20in%20TheTImes%20of%20India%20dated%2030-07-2024.pdf), [Deccan Herald](https://www.deccanherald.com/india/karnataka/central-audit-reveals-plastic-recycling-scam-in-karnataka-2761182)). Every fake tonne is waste that was reported as recycled and went to a landfill, a drain or a kiln instead.

EPRFlow is an open-source web app that closes the gap between what is sold and what is verifiably recycled. It computes each company's targets from its own sales data, runs fraud checks on every recycling certificate before it can be counted, reads documents with AI for a person to approve, measures the result in tonnes, and files the CPCB return from numbers that can be proven.

> **Regulatory values in seed data are placeholders.** Verify them against the latest CPCB notification before relying on any calculation.

## Arbiter Hacks V1 — Theme track: Rethinking Waste

**The waste problem and how we measure success.** We target unverified recycling under India's plastic, e-waste and battery EPR schemes: producers prove their recycling obligation with certificates, but fake, double-sold and over-capacity certificates let waste be reported as recycled that never was. EPRFlow makes every producer's obligation computable from its own sales data and refuses to count any certificate that fails a check: a number already claimed by another company, a recycler over its registered capacity or suspended, an identical document, impossible dates. Success is measured on the **Waste impact** page in tonnes, not in filings: (1) verifiably recycled tonnes as a share of tonnes placed on market, (2) tonnes of claimed recycling held back by the checks, which would otherwise have reached CPCB as recycling, and (3) the unproven gap to target and the Environmental Compensation it exposes. A deployment is working when the first number rises year on year, the second stays visible instead of disappearing into approved returns, and the third reaches zero before the filing deadline.

- **Demo video:** [docs/eprflow-demo.mp4](docs/eprflow-demo.mp4) (1:58, narrated, captioned; how it is made is under [Demo](#demo)) · YouTube: _add the link after upload_
- **Live demo:** _add the Vercel URL_ · demo accounts are listed under [Local setup](#demo-accounts-password-demo12345) (password `Demo@12345`)
- **Where to look first:** Waste impact → Certificates (open the flagged certificate `EPR/MH-0412/2026/000777`) → AI extraction → Reports (CPCB annual return)
- **Submission text, rubric mapping and checklist:** [docs/HACKATHON.md](docs/HACKATHON.md)

| Waste impact | Double-sold certificate blocked |
|---|---|
| ![Waste impact page: placed on market, verifiably recycled, held back by checks, still unproven](docs/screenshots/03-impact.png) | ![Certificate page with the cross-company duplicate flag and approval blocked](docs/screenshots/06-fraud-check.png) |
| ![Dashboard with the waste impact strip](docs/screenshots/02-dashboard.png) | ![AI extraction review next to the document](docs/screenshots/05-ai-extraction.png) |

**Status:** All seven phases of [the plan](docs/PHASE-0-PLAN.md) are built (foundation, data entry, targets, certificates & fraud checks, AI extraction, reports & reminders, landing page / pricing / consultant view), plus account settings, plan & usage, leaving or deleting an organisation, and the waste impact view. What is still missing is listed under [Not built yet](#not-built-yet).

## Demo

- **Film (1:58, narrated, captioned):** [docs/eprflow-demo.mp4](docs/eprflow-demo.mp4) — the waste problem, then each feature, then the impact page and the stack, with no dead air between scenes. YouTube: _add the link after upload_.
- **Screenshots:** [docs/screenshots](docs/screenshots) — 1500×1000, the Devpost gallery size. [docs/youtube-thumbnail.png](docs/youtube-thumbnail.png) is the video thumbnail.
- **Slides:** [docs/EPRFlow-Product-Overview.pptx](docs/EPRFlow-Product-Overview.pptx) — 13-slide deck with speaker notes.
- **Demo data:** `npm run db:seed` creates *Demo Consumer Goods* (4 users, 3 GSTINs, 3 brands, 3 plants, 18 months of material data, audit history, a pending invite) and *GreenPack Industries* (a second client for the consultant account). The seed includes a double-sold certificate so the fraud checks and the impact page have something to show.
- **Re-make the film.** Needs ffmpeg on PATH and a seeded database. The stand-in AI reader (`AI_PROVIDER=fake`) is honoured only by the dev server, never in production builds.

  ```bash
  npm run demo:narrate          # Edge neural voice, one clip per sentence with 0.18 s gaps and word timestamps → demo/narration/ (DEMO_VOICE, DEMO_RATE to change it)
  AI_PROVIDER=fake npm run dev  # in another terminal
  npm run demo:record           # Playwright: camera moves, highlights and callouts cued on the narrator's words → demo/eprflow-demo.webm + demo/timeline.json (DEMO_URL if not :3000)
  npm run demo:render           # cuts loading gaps, lays the narration, burns in word-synced captions, adds sound cues and a ducked music bed, masters to −14 LUFS → docs/eprflow-demo.mp4
  npm run demo:screenshots      # → docs/screenshots/      npm run demo:thumbnail → docs/youtube-thumbnail.png
  ```

  Scene lengths follow the narration (`demo/narration.json`), so every cut lands on the word it belongs to. `DEMO_MUSIC=track.mp3` replaces the synthesized bed with your own track; `DEMO_STEMS=1` also writes the raw and ducked bed to `demo/` for checking levels.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind v4 + shadcn/ui · PostgreSQL + Prisma 7 · Auth.js v5 · Zod · Vitest · Playwright.
Hosting: **Vercel + Neon Postgres** — no Docker; local development also runs against Neon.

## Local setup

Requirements: Node 20+ (24 recommended) and a free [Neon](https://neon.tech) project.

1. In Neon, create a branch named `dev` (keep `main` for production).
2. Copy `.env.example` to `.env` and paste the `dev` branch's **pooled** URL into `DATABASE_URL` and its **direct** URL into `DIRECT_URL` (Neon → Connect → toggle "Connection pooling").
3. Set `AUTH_SECRET` (`npx auth secret`).

```bash
npm install                     # also runs `prisma generate`
npm run db:migrate              # apply migrations
npm run db:seed                 # categories + demo company
npm run dev                     # http://localhost:3000
```

### Demo accounts (password `Demo@12345`)

| Email | Role |
|---|---|
| admin@demo.eprflow.in | Admin |
| compliance@demo.eprflow.in | Compliance Manager |
| consultant@demo.eprflow.in | Consultant |
| viewer@demo.eprflow.in | Viewer |
| ops@eprflow.in | Platform admin: regulation rules, recyclers and organisation plans under `/admin` |

With `SMTP_HOST` empty, emails (e.g. invitations) are printed to the dev server console, and the invite link is also shown in the UI. To see the real emails without sending them to anyone, put Mailtrap Sandbox SMTP credentials in `.env` (see `.env.example`): every message lands in your Sandbox inbox.

### Google login (optional)

Create an OAuth client in Google Cloud Console with redirect URI `http://localhost:3000/api/auth/callback/google`, then set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. The Google button only appears when both are set.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Unit tests (Vitest) — domain logic and tenant scoping |
| `npm run test:e2e` | End-to-end tests (Playwright; needs the seeded Neon `dev` branch, `npx playwright install chromium` once). Not run in CI because they need a database |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run db:migrate` | Create/apply migrations in dev |
| `npm run db:seed` | Seed reference data and the demo company |
| `npm run db:studio` | Browse the database |
| `npm run demo:narrate` / `demo:record` / `demo:render` | Re-make the demo film (see [Demo](#demo)); `demo:screenshots` and `demo:thumbnail` make the README screenshots and the YouTube thumbnail |

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs typecheck, lint and unit tests on every push to `main` and on pull requests.

## Project layout

```
prisma/              schema, migrations, seed
src/app/             routes: (auth), onboarding, o/[orgSlug]/…  (tenant app)
src/features/        server actions per feature (Zod-validated, permission-checked, audited)
src/lib/domain/      pure business logic + unit tests (no Prisma / Next imports)
src/lib/db/          base Prisma client + tenant-scoped client
src/lib/auth/        session + org context (data access layer)
src/components/      ui/ (shadcn) and app/ (shared app components)
e2e/                 Playwright specs
```

### Tenant isolation

Feature code never touches the raw Prisma client. `getOrgContext(orgSlug)` checks membership (non-members get a 404) and returns `db`, a client that injects `organizationId` into every query and rejects writes to other tenants — see [src/lib/db/tenant-scope.ts](src/lib/db/tenant-scope.ts) and its tests. An ESLint rule blocks importing `@/lib/db/client` outside auth/onboarding code.

### Material data import

Upload CSV or Excel (`.xlsx`, up to 5 MB / 5,000 rows) from **Materials → Import**. Files are parsed and validated server-side and nothing is saved until you review the result: every problem is listed with its spreadsheet row, column and value, and the failing rows can be downloaded with an `errors` column to fix and re-upload. Rows that duplicate data already in EPRFlow are rejected so quantities are never double-counted. Validation rules live in [src/lib/domain/materials/import.ts](src/lib/domain/materials/import.ts) and are unit-tested.

### EPR targets & regulation rules

Obligations are computed by a pure engine ([src/lib/domain/obligations/calculate.ts](src/lib/domain/obligations/calculate.ts), unit-tested) from the organisation's material data, approved certificates and the `RegulationRule` table:

- **Base** = average of the previous two FYs placed on market (pre-consumer excluded) — the method and look-back come from the rule's `parameters`.
- **Target** = base × EPR %; **minimum recycling** = target × recycling %; end-of-life certificates count only toward the rest.
- **EC risk** = remaining obligation × the category's EC rate; **recycled content** = this FY's quantity × the mandated %.

No regulatory number is hard-coded. Rules are versioned: a platform admin's edit creates a new version, and obligation snapshots store the rule ids they used. **Seeded values are placeholders** (`isVerified = false`, "VERIFY WITH LATEST CPCB NOTIFICATION") and every screen that uses them shows a warning until an admin verifies them.

Alerts ("You are 40% behind on Cat II target with 3 months left") are rebuilt after each dashboard view and daily by Vercel Cron (`/api/cron/compliance`, protected by `CRON_SECRET` — set it in Vercel's env vars).

### Waste impact

`/o/[org]/impact` answers the question compliance screens avoid: of everything placed on market this year, how much has verifiably come back? It is computed by a pure function ([src/lib/domain/impact/summary.ts](src/lib/domain/impact/summary.ts), unit-tested) from the obligation engine's result and every certificate of the year:

| Figure | Meaning |
|---|---|
| Placed on market | This FY's material entries; all of it will become waste |
| Target | What the rules require to be taken back, from the obligation engine |
| Verifiably recycled | Approved recycling and end-of-life certificates, the only tonnes that count |
| Held back by checks | Draft or submitted certificates with an open **high** fraud flag: claimed recycling that cannot be approved |
| Under review / Rejected | Claims still being checked, or turned down by a reviewer |
| Still unproven | Target − verified, with the Environmental Compensation it exposes |

The page shows the year's claims as one bar against the target, the same figures per category and waste stream, the open flags by type, and the definition of every figure. The dashboard carries a compact strip of the same four numbers. Everything is derived from records; nothing is estimated.

### Certificates & fraud checks

Certificates move through **Draft → Awaiting approval → Approved / Rejected**; only Admins approve, and only approved certificates count towards targets. Every save, submit and approval runs the checks in [src/lib/domain/fraud/checks.ts](src/lib/domain/fraud/checks.ts) (pure, unit-tested):

| Check | Severity |
|---|---|
| Same number already claimed by another organisation on EPRFlow (never says which) | High |
| Identical file (SHA-256) already attached elsewhere | High |
| Recycler suspended, or registration expired before the issue date | High |
| Recycler's certificates for the category/FY, across all buyers, exceed its registered capacity | High |
| Recycler unverified / not registered for the category | Medium |
| Issue date in the future or outside the FY, before the recycler's registration, transfer before issue | Medium |
| Price per kg more than 50% from the platform median (≥ 5 samples) | Low |

Approval is blocked while a **high** flag is open; flags can be dismissed with a note (kept in the audit log), and resolve themselves when the condition goes away. Cross-tenant checks read only aggregates. The daily cron re-checks open certificates.

**Files** (certificate PDFs, invoices) are checked by their bytes, not their name (PDF/PNG/JPEG/WebP, 4 MB — Vercel's request limit is 4.5 MB), fingerprinted, and stored privately: Vercel Blob with `access: "private"` in production, Postgres (`STORAGE_DRIVER=database`) locally. They are streamed only to members of the owning organisation via `/o/[org]/files/[id]`.

The **recycler directory** shows verification, capacity use across EPRFlow, ratings and your price history; teams can add private (unverified) recyclers, and platform admins verify recyclers and set capacity at `/admin/recyclers`.

### AI extraction

`/o/[org]/extractions`: upload an EPR certificate or an invoice; the AI reads it after the upload responds (`after()`), and the reviewer checks every value next to the document. Low-confidence fields and the model's warnings are listed; nothing is saved until the reviewer approves — certificates become drafts (then the normal approval and fraud checks), invoice lines become material entries (source "AI").

- Providers: **Google Gemini** (`GEMINI_API_KEY`, free tier, model `GEMINI_MODEL`, default `gemini-3.5-flash-lite`, retried once on `GEMINI_FALLBACK_MODEL` when overloaded) or **Anthropic Claude** (`ANTHROPIC_API_KEY`, model `ANTHROPIC_MODEL`, default `claude-opus-5-5`, with server-side refusal fallback). Claude is used when both keys are set; `AI_PROVIDER=gemini|claude` forces one. Both get the same prompt and JSON schema, and every reply is validated with Zod; token usage is stored per document.
- Gemini's free tier has daily request limits, and Google may use free-tier content to improve its products — use a paid key for confidential customer documents in production.
- Without any key the upload still works and the values are entered by hand.
- `AI_PROVIDER=fake` (development only) returns fixed sample data; the e2e tests use it.
- Uploads are rate-limited (100 per organisation per hour) because each one is a paid API call.

### Reports

`/o/[org]/reports` builds files from live data — nothing is stored, so a report always reflects the current numbers:

| Report | Formats | Contents |
|---|---|---|
| CPCB annual return | XLSX, PDF | Entity details, state-wise quantities introduced, obligation and fulfilment, certificates used, recycled content — laid out like the CPCB EPR portal return |
| Obligation summary | PDF, XLSX | Score, target, fulfilment, remaining and EC exposure by category |
| Material register | XLSX, CSV | Every entry for the FY with brand, plant, GSTIN and source |
| Certificate register | XLSX, CSV | Every certificate; cost columns only for roles that can see costs |
| Audit log export | CSV, XLSX | From the audit log page, with its filters (record type, person, date range) |

Builders are pure functions ([src/lib/domain/reports/build.ts](src/lib/domain/reports/build.ts)) feeding three renderers in [src/lib/reports/](src/lib/reports/) (ExcelJS, pdf-lib, formula-safe CSV). Each download is recorded in report history and the audit log with a SHA-256 fingerprint, and is rate-limited per user.

### Compliance calendar & reminders

- **Statutory deadlines** (annual return, EPR fulfilment) are generated per waste stream from versioned `FILING_DEADLINE` rules — e.g. `{"deadlines":[{"key":"annual-return","title":"Annual return","month":6,"day":30,"yearOffset":1}]}` = "30 June after the FY ends". Seeded dates are placeholders like every other rule. Editing the rule moves open deadlines and their reminders.
- **Internal deadlines** can be added, edited, completed and deleted by Admins, Compliance Managers and Consultants.
- **Email reminders** go to every Admin and Compliance Manager on the chosen days (default 30, 7 and 1 days before) at 6 AM IST, sent by the same daily cron. Each reminder is claimed before sending, so overlapping runs never double-send; reminders for completed deadlines or former members are cancelled. **Set the SMTP variables in production** — without `SMTP_HOST`, reminders are logged and marked "not delivered".
- **WhatsApp:** every deadline has a share button with ready-to-send text (`wa.me` link); automatic WhatsApp sending is a later integration.
- Deadlines due within 7 days or overdue raise alerts and appear on the dashboard.

### Security measures

| Area | What's in place |
|---|---|
| Tenant isolation | Tenant-scoped Prisma client + membership check on every page/action; non-members get 404 |
| Authorization | Single role/permission table ([permissions.ts](src/lib/domain/permissions.ts)), re-checked inside every server action |
| Authentication | Argon2 password hashing, constant-time login (no email enumeration by timing), 7-day sessions, proxy redirects signed-out users |
| Brute force | Postgres-backed rate limits on login (per IP + per email), signup, invites and invite acceptance |
| Input validation | Zod on every input; text is Unicode-normalised and stripped of control / zero-width / bidi-override characters; strict PAN, CIN, GSTIN (checksum) formats |
| Browser protections | Per-request CSP nonce, `frame-ancestors 'none'`, HSTS, nosniff, strict referrer policy, Permissions-Policy, no `x-powered-by` |
| Redirects | Only same-site relative `callbackUrl`s are honoured (blocks open redirects) |
| Errors | Users see clear messages; unexpected errors show only a reference id — stack traces and SQL never reach the browser |
| Audit trail | Every change logged with actor, IP and user agent; secrets are stripped from logged values |
| Secrets | Invite tokens stored as SHA-256 hashes; env vars validated at startup ([env.ts](src/lib/env.ts)) |
| Password reset | One-time link valid 1 hour, token stored hashed, same response for unknown emails, rate-limited; a reset signs the account out of every other session |
| Password change | On `/account`: needs the current password, wrong attempts rate-limited per user, signs out every other session |

## Deploying (Vercel + Neon)

See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** for the full guide: Neon branches, Vercel Blob, environment variables, migrations on deploy, reference-data seed (`npm run db:seed:reference` — never the demo seed in production), creating the first platform admin (`node scripts/make-platform-admin.mjs <email>`), verifying regulation rules, cron, Google sign-in and a security checklist.

## Consultant view and pricing

- `/consultant` lists every company a user belongs to — status, remaining obligation, EC risk, alerts, approvals waiting and the next deadline — worst first. It is linked from the organisation switcher for users in more than one company.
- `/pricing` and the landing page show the Starter / Growth / Enterprise plans from [src/lib/pricing.ts](src/lib/pricing.ts); their numeric limits (members, GSTINs, waste streams, AI extractions per FY) are in [src/lib/domain/plans.ts](src/lib/domain/plans.ts). Prices are indicative.
- **Settings → Plan & usage** shows each organisation's usage against its plan and says which plan would cover it. Limits are informational: nothing is blocked. Billing is not connected, so platform admins set plans at `/admin/organizations` (recorded in the organisation's audit log).

## Accounts and organisations

- `/account` (user menu → Account settings): change your name or password, see your sign-in methods and the organisations you belong to. Google-only accounts add a password through "Forgot password".
- **Settings → Leave or delete**: any member can leave (the last admin must promote someone first). An admin can delete the organisation after typing its name. Deletion is soft: the organisation disappears for its members, cron jobs, reminders and invitations, but its records are kept, and its certificate numbers still count in cross-organisation duplicate checks. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) to restore one.

## Not built yet

| Gap | Today |
|---|---|
| Online billing and payments | Plans are set by a platform admin; plan limits are shown but not enforced |
| Email verification at signup | Any email address can sign up; invited members prove their address through the invite link |
| Automatic WhatsApp reminders | Deadlines have a share button with ready-made text (`wa.me` link); reminders are sent by email |
| S3 / Cloudflare R2 storage driver | Vercel Blob in production, Postgres for local development |
| Postgres row-level security | Tenant isolation is enforced by the tenant-scoped Prisma client and membership checks (the plan lists RLS as optional hardening) |
| Restoring a deleted organisation in the UI | A database update; see the deployment guide |
| End-to-end tests in CI | Run locally against the Neon `dev` branch |
| Verified regulation values | Every seeded rule is a placeholder until a platform admin verifies it against the latest CPCB notification |
