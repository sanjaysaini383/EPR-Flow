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
- [ ] **Demo video, 2–3 minutes, on YouTube or Vimeo.** [eprflow-demo.mp4](eprflow-demo.mp4) is 1:58 and ready. Upload it with [youtube-thumbnail.png](youtube-thumbnail.png) and the description below, then paste the link into the README's hackathon section and the Devpost form.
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

Next.js 16 (App Router, server actions), TypeScript, Tailwind v4 with shadcn/ui, PostgreSQL on Neon through Prisma 7, Auth.js v5, Zod on every input, Vitest for the domain logic and Playwright for end-to-end tests, deployed on Vercel with Vercel Cron and private Vercel Blob storage. The business logic (obligation engine, fraud checks, impact summary, import validation, report builders) lives in pure functions with no framework imports, so it is unit-tested in isolation and the regulation can change without a code change. Multi-tenancy is enforced by a tenant-scoped Prisma client plus a lint rule that stops feature code from reaching the raw client. AI extraction uses Google Gemini or Anthropic Claude behind one prompt and one JSON schema, validated with Zod and retried on overload; every extracted field carries a confidence score, fields under 75% are listed first for the reviewer, the model's own warnings become review notes, and nothing is saved until a person approves.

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
| Presentation & demo clarity | 20% | 1:58 narrated film with no dead air: word-synced captions, sound cues on every highlight and a music bed that ducks under the voice, following the problem → feature → impact arc with chapters; README that leads with the problem, the measurement and screenshots |

## The film (1:58) and the YouTube description

[docs/eprflow-demo.mp4](eprflow-demo.mp4) is recorded from the live app on the seeded demo company (`npm run demo:record`), narrated sentence by sentence with Microsoft Edge's neural voice (`npm run demo:narrate`) and finished with `npm run demo:render`, which cuts the loading waits, burns in word-synced captions, adds the sound cues and the music bed and masters the voice to −14 LUFS. Upload it unlisted or public, then paste this description (chapters make YouTube show a chaptered timeline):

```
Proof that the plastic, electronics and batteries you sell actually get recycled.

India's EPR rules make producers pay for recycling what they sell and prove it with certificates
from recyclers. In 2024 CPCB audits found about 6 lakh fake certificates at four recyclers.
EPRFlow computes each producer's targets from its own sales data, refuses to count any certificate
that fails a fraud check, reads documents with AI for a person to approve, and measures the result
in verified tonnes.

Source:  https://github.com/sanjaysaini383/EPR-Flow
Live:    <Vercel URL> (compliance@demo.eprflow.in / Demo@12345)

── Chapters ──
0:00  Recycling you can't verify is just a story
0:15  EPRFlow
0:18  Dashboard — the strip that matters
0:32  Targets computed from your own data
0:45  AI reads the document, a person approves
0:59  Fraud checks — a double-sold certificate, caught
1:14  Waste impact in verified tonnes
1:29  CPCB annual return in one click
1:34  Deadlines and the audit log
1:37  Consultant view
1:40  The stack
1:52  Recycling you can prove

── Notes ──
Built for Arbiter Hacks V1, Theme track "Rethinking Waste". Every screen is the live app on a
seeded demo database; the certificate read on camera is a sample document, and the AI reader
shown is the deterministic stand-in used for demos and tests (Gemini or Claude in production).
Narration: Microsoft Edge neural TTS. Music: synthesized pad, generated by the render script.

#RethinkingWaste #EPR #Recycling #India #Hackathon
```

## Side prizes worth claiming

- **Best ML Usage.** The AI document reader is not a demo bolt-on: Gemini or Claude read certificates and invoices into one strict JSON schema, every field carries a confidence score, fields under 75% are listed for the reviewer first, warnings from the model (a hand-written correction, a missing GSTIN) become review notes, and nothing is saved until a person approves. Output is validated with Zod, the Gemini call retries on a fallback model when overloaded, token usage is stored per document, and uploads are rate-limited. See [src/lib/ai/extract.ts](../src/lib/ai/extract.ts) and [src/lib/domain/extraction/map.ts](../src/lib/domain/extraction/map.ts). Mention this explicitly in the Devpost "How we built it" section (already included above).
- **Best Pitch.** The film opens with the problem and a number, names the product at 0:15, shows one proof per feature, and closes on the measurement. Keep the Devpost tagline identical to the film's closing line.

## Built during the hackathon window (commits since 20 October 2026)

The waste impact view, the problem-first README and this submission kit were added on 16 December 2026; the narrated film, screenshots, thumbnail and the scripts that make them on 17 December. Earlier commits in the window:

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
