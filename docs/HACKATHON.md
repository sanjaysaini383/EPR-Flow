# Arbiter Hacks V1 — submission kit

Everything needed to submit EPRFlow on Devpost, ready to paste. Fill the two placeholders (YouTube link, live URL) and tick the checklist.

- **Hackathon:** [Arbiter Hacks V1](https://arbiter-hacks-v1.devpost.com/) (online, global, free)
- **Track:** Theme — *Rethinking Waste*. A project may be entered in one track only.
- **Deadline:** 20 December 2026, 9:00 pm PST = 21 December 05:00 UTC = 21 December 10:30 am IST. Late submissions are not judged.
- **Theme rubric:** Impact on the waste problem 35% · Technical execution 25% · Feasibility 20% · Presentation & demo clarity 20%. Judges check that the waste theme is central, not bolted on.

## Checklist

- [ ] **Eligibility.** Devpost lists the event as open to students aged 13+; companies and professional organisations are excluded. Confirm you qualify under the official rules before entering.
- [ ] **Pre-existing work.** The official rules page could not be read from the build machine. The repo's first commit is 19 October 2026, one day before the 20 October start; the bulk of the work (phases 2–7, CI, AI providers, the waste impact view) was committed inside the window (list at the end). If the rules ask for it, describe what was built during the period.
- [ ] **Public repository:** https://github.com/sanjaysaini383/EPR-Flow (public).
- [ ] **Demo video, 2–3 minutes, on YouTube or Vimeo.** Re-record with `node scripts/record-demo.mjs` (see README → Demo), upload, then paste the link into the README's hackathon section and the Devpost form.
- [ ] **Live URL** (optional, but it is most of the Feasibility score). Deploy per [DEPLOYMENT.md](DEPLOYMENT.md) with a *demo* Neon database seeded by `npm run db:seed`, set `AI_PROVIDER=fake` or a Gemini key, and paste the URL into the README and Devpost. Keep the demo accounts' password as `Demo@12345` so judges can log in.
- [ ] **Devpost form.** Copy the sections below. Devpost's "Built with" field takes the tag list at the end.
- [ ] **Theme-track paragraph.** Required for the Theme track; it is the first section below.

## Devpost form

### Project name

EPRFlow

### Tagline (one line)

Proof that the plastic, electronics and batteries you sell actually get recycled.

### Theme track: the waste problem we target and how we measure success

We target unverified recycling under India's Extended Producer Responsibility schemes for plastic packaging, e-waste and batteries. Producers, importers and brand owners must take back a share of what they sell every year and prove it by buying certificates from registered recyclers; CPCB audits in 2024 found about 6 lakh fake certificates at four recyclers, and one unit that was not operating had "recycled" 3.48 lakh tonnes on paper. Every fake tonne is waste reported as recycled that went to a landfill, a drain or a kiln. EPRFlow makes each producer's obligation computable from its own sales data and refuses to count any certificate that fails a check: a number already claimed by another company, a recycler over its registered capacity or suspended, an identical document, impossible dates. Success is measured on the Waste impact page in tonnes rather than filings: (1) verifiably recycled tonnes as a share of tonnes placed on market, (2) tonnes of claimed recycling held back by the checks, which would otherwise have reached CPCB as recycling, and (3) the unproven gap to target and the Environmental Compensation it exposes. A deployment is working when the first number rises year on year, the second stays visible instead of vanishing into approved returns, and the third reaches zero before the filing deadline.

### Inspiration

India's EPR rules are the country's main instrument for financing recycling, and they run on paper. Compliance teams compute targets in Excel, re-type certificates from PDFs, and have no way to know whether a certificate they bought was also sold to someone else. When the 2024 audits showed how many certificates were fake, the lesson was not that producers are careless; it was that nobody in the chain has a tool that checks. We built one.

### What it does

- **Targets from your own data.** Material placed on market (entered by hand, imported from CSV/Excel, or read from invoices by AI) feeds a pure obligation engine. Every regulatory number is a versioned rule in the database, never code, and every figure shows which rule version produced it.
- **Fraud checks on every certificate.** Before a recycling or end-of-life certificate can be approved it is checked for a number already claimed anywhere on the platform (without revealing by whom), identical files by SHA-256, suspended or expired recyclers, recyclers whose certificates exceed their registered capacity across all buyers, impossible dates and outlier prices. A high-severity flag blocks approval.
- **AI document reading with human approval.** Upload a certificate or an invoice; Gemini or Claude reads it into a strict schema, low-confidence fields are highlighted next to the document, and nothing is saved until a reviewer approves.
- **Waste impact in tonnes.** Placed on market, target, verifiably recycled, held back by checks, under review, rejected and still unproven, per category and waste stream, for any financial year, plus the open flags by type and the definition of every figure.
- **Filing and deadlines.** CPCB annual return and registers in Excel or PDF from live data, a statutory calendar with email reminders, alerts when a category is behind, a consultant view across client companies, and an audit log of every change.

### How we built it

Next.js 16 (App Router, server actions), TypeScript, Tailwind v4 with shadcn/ui, PostgreSQL on Neon through Prisma 7, Auth.js v5, Zod on every input, Vitest for the domain logic and Playwright for end-to-end tests, deployed on Vercel with Vercel Cron and private Vercel Blob storage. The business logic (obligation engine, fraud checks, impact summary, import validation, report builders) lives in pure functions with no framework imports, so it is unit-tested in isolation and the regulation can change without a code change. Multi-tenancy is enforced by a tenant-scoped Prisma client plus a lint rule that stops feature code from reaching the raw client. AI extraction uses Google Gemini or Anthropic Claude behind one prompt and one JSON schema, validated with Zod and retried on overload.

### Challenges we ran into

- Making cross-company fraud checks useful without leaking data: the checks only ever see aggregates (a count, a sum, a median), so a company learns that a certificate number is already claimed elsewhere but never by whom.
- Keeping regulatory numbers honest: CPCB values change by notification, so every seeded rule is marked unverified and every screen that uses one says so until an administrator verifies it.
- Free-tier AI reliability: Gemini's free tier returns 503 under load, so extraction retries once on a fallback model and the reviewer sees a plain message rather than an error code.
- Defining "impact" without inventing numbers: we deliberately report tonnes derived from records (verified, held, unproven) instead of estimated CO₂ figures that would be hard to defend.

### Accomplishments we're proud of

A production-grade, multi-tenant application with 160+ unit tests and a Playwright suite; a fraud-check layer that would have caught the double-sold and over-capacity certificates behind the 2024 audits; an impact page that turns compliance data into the one number that matters for waste: how much of what was sold verifiably came back.

### What we learned

EPR is a data-integrity problem before it is a recycling problem. The recycling capacity exists; the leak is between what is claimed and what is checked. Small design choices (counting only approved certificates, blocking approval on high-severity flags, showing held-back tonnes instead of hiding them) change what gets reported to the regulator.

### What's next

- Pull recycler registrations and capacities from the CPCB portal instead of a platform-admin table, and verify certificate numbers against the portal directly.
- Row-level security in Postgres as a second layer under the tenant-scoped client.
- WhatsApp reminders and online billing.
- Publish anonymised platform-wide statistics (held-back tonnes by flag type) so regulators and researchers can see where the leaks are.

### Built with (tags)

nextjs, typescript, react, tailwindcss, postgresql, prisma, neon, vercel, auth.js, zod, vitest, playwright, google-gemini, anthropic-claude, exceljs, pdf-lib

### Links

- Repository: https://github.com/sanjaysaini383/EPR-Flow
- Demo video: _YouTube link_
- Live demo: _Vercel URL_ (log in as `compliance@demo.eprflow.in` / `Demo@12345`)

## How the entry maps to the rubric

| Criterion | Weight | Where to look |
|---|---|---|
| Impact on the waste problem | 35% | Theme paragraph; Waste impact page (verified vs placed on market, held-back tonnes); fraud checks that stop fake recycling from being counted |
| Technical execution | 25% | Pure, unit-tested domain layer; tenant-scoped data access; versioned regulation rules; AI extraction with schema validation and fallback; CI on every push |
| Feasibility | 20% | Deployed on Vercel + Neon with cron, private file storage, rate limits and a security checklist; works without any AI key; honest placeholders for regulatory values |
| Presentation & demo clarity | 20% | 2½-minute captioned video that follows the problem → feature → impact arc; README that leads with the problem and the measurement |

## Video script (about 2:30)

| Time | Screen | Caption |
|---|---|---|
| 0:00 | Title card | EPRFlow — proof that what you sell actually gets recycled |
| 0:04 | Problem card | India's recycling runs on certificates, and the certificates leak (6 lakh fake certificates, 2024) |
| 0:12 | Solution card | Count only what can be proven: sales data → targets → checked certificates → verified tonnes → CPCB return |
| 0:16 | Dashboard | Compliance score, obligation, EC risk, and the waste impact strip |
| 0:28 | Targets | Targets computed from sales data and the applicable rule, with the rule version |
| 0:36 | AI extraction | Upload a certificate, AI reads it, reviewer checks low-confidence fields side by side |
| 0:56 | Certificates | The double-sold certificate is flagged; approval is blocked |
| 1:10 | Waste impact | Placed on market, verifiably recycled, held back by checks, still unproven; the held-back tonnes never reach CPCB |
| 1:24 | Reports | CPCB annual return in one click |
| 1:35 | Calendar, audit log | Deadlines with reminders; every change logged |
| 1:47 | Consultant view | Every client company, riskiest first |
| 1:56 | Closing cards | What changes; open source, repository link |

## Built during the hackathon window (commits since 20 October 2026)

The waste impact view, the problem-first README and this submission kit were added on 16 December 2026. Earlier commits in the window:

- 2026-10-20 — Phase 3: rule resolution, obligation engine and alert builder with tests
- 2026-10-20 — Phase 3: regulation rules, obligation engine, targets page and compliance dashboard
- 2026-10-21 — Replace demo walkthrough with a 2-minute product pitch video
- 2026-10-21 — Phase 6: deadline, reminder and report domain logic with renderers and tests
- 2026-10-21 — Phase 6: reports, compliance calendar, email reminders and audit log filters
- 2026-10-21 — Phase 4: certificates, recycler directory and fraud detection
- 2026-10-21 — Phase 5: AI extraction of certificates and invoices with side-by-side review
- 2026-10-22 — Phase 7: landing page with pricing, consultant view, deployment guide
- 2026-10-22 — Free AI option (Google Gemini) and password reset
- 2026-10-23 — Pitch video and deck: problem first, then how each feature solves it
- 2026-10-29 — CI: typecheck, lint and unit tests on every push
- 2026-10-29 — Account settings: change name and password while signed in
- 2026-10-29 — Plan & usage page; platform admins set each organisation's plan
- 2026-10-29 — Leave or delete an organization
- 2026-10-29 — Remove the "coming in phase N" placeholder; document what is not built yet
- 2026-11-04 — some changes made
- 2026-11-04 — Default Gemini extraction to gemini-3.5-flash-lite
- 2026-11-04 — Ignore stray whitespace in SMTP settings
- 2026-11-04 — Check email setup through isEmailConfigured() everywhere
- 2026-11-04 — Tell reviewers when Gemini is overloaded instead of showing "error (503)"
- 2026-11-04 — Retry Gemini extraction once on a fallback model when overloaded
- 2026-11-04 — Document Mailtrap Sandbox for testing email without real delivery
