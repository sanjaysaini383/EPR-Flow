import { describe, expect, it } from "vitest";
import { buildImpactSummary, countOpenFlags, impactHeadline, isHeld, type ImpactCertificateRow } from "../impact/summary";
import { calculateCompliance, type CertificateRow, type QuantityRow } from "../obligations/calculate";
import type { Rule } from "../rules/resolve";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

const CAT_I = { id: "c1", code: "PLASTIC_CAT_I", name: "Category I – Rigid plastic packaging", stream: "PLASTIC", sortOrder: 0 };
const CAT_II = { id: "c2", code: "PLASTIC_CAT_II", name: "Category II – Flexible plastic packaging", stream: "PLASTIC", sortOrder: 1 };
const ITEW = { id: "e1", code: "EWASTE_ITEW", name: "IT & telecommunication equipment", stream: "EWASTE", sortOrder: 2 };

let seq = 0;
const rule = (over: Partial<Rule>): Rule => ({
  id: `r${++seq}`,
  stream: "PLASTIC",
  categoryId: null,
  entityType: null,
  ruleType: "EPR_TARGET",
  financialYear: null,
  value: 100,
  unit: "PERCENT",
  parameters: { baseMethod: "AVERAGE_PREVIOUS_YEARS", lookbackYears: 2, deductPreConsumer: true },
  effectiveFrom: d("2024-04-01"),
  effectiveTo: null,
  version: 1,
  isVerified: true,
  ...over,
});

const RULES: Rule[] = [
  rule({ id: "epr-plastic" }),
  rule({ id: "epr-ewaste", stream: "EWASTE", value: 60 }),
  rule({ id: "rec-1", ruleType: "RECYCLING_TARGET", categoryId: "c1", value: 70, parameters: null }),
  rule({ id: "rc-1", ruleType: "RECYCLED_CONTENT", categoryId: "c1", value: 30, parameters: null }),
  rule({ id: "ec-1", ruleType: "EC_RATE", value: 5, unit: "INR_PER_KG", parameters: null }),
];

const qty = (over: Partial<QuantityRow>): QuantityRow => ({
  financialYear: "2025-26",
  categoryId: "c1",
  entityType: "BRAND_OWNER",
  stateCode: "MH",
  quantityKg: 1000,
  recycledContentKg: null,
  isPreConsumer: false,
  ...over,
});

const cert = (over: Partial<ImpactCertificateRow>): ImpactCertificateRow => ({
  categoryId: "c1",
  type: "RECYCLING",
  status: "APPROVED",
  quantityKg: 100,
  openFlags: [],
  ...over,
});

/** Two previous years of 1,000 kg → base 1,000 kg → target 1,000 kg for Cat I; 500 kg for Cat II. */
const QUANTITIES: QuantityRow[] = [
  qty({ financialYear: "2024-25" }),
  qty({ financialYear: "2025-26" }),
  qty({ financialYear: "2026-27", quantityKg: 1200, recycledContentKg: 300 }),
  qty({ financialYear: "2024-25", categoryId: "c2", quantityKg: 500 }),
  qty({ financialYear: "2025-26", categoryId: "c2", quantityKg: 500 }),
  qty({ financialYear: "2026-27", categoryId: "c2", quantityKg: 800 }),
];

const CERTIFICATES: ImpactCertificateRow[] = [
  cert({ quantityKg: 400 }), // approved recycling, Cat I
  cert({ quantityKg: 100, type: "END_OF_LIFE" }), // approved EoL, Cat I
  cert({ quantityKg: 250, status: "PENDING_APPROVAL", openFlags: [{ type: "DUPLICATE_CROSS_TENANT", severity: "HIGH" }] }), // held
  cert({ quantityKg: 50, status: "DRAFT", openFlags: [{ type: "PRICE_OUTLIER", severity: "LOW" }] }), // pending (low flag only)
  cert({ quantityKg: 75, status: "REJECTED" }),
  cert({ categoryId: "c2", quantityKg: 200 }), // approved, Cat II
  cert({ categoryId: "c2", quantityKg: 120, status: "PENDING_APPROVAL", openFlags: [{ type: "CAPACITY_EXCEEDED", severity: "HIGH" }, { type: "UNVERIFIED_RECYCLER", severity: "MEDIUM" }] }), // held
  cert({ categoryId: "e1", quantityKg: 30 }), // approved in a category with no material data (no target line)
];

function compliance(certificates = CERTIFICATES) {
  const approved: CertificateRow[] = certificates
    .filter((c) => c.status === "APPROVED")
    .map((c) => ({ financialYear: "2026-27", categoryId: c.categoryId, type: c.type, quantityKg: c.quantityKg, costInr: null }));
  return calculateCompliance({
    financialYear: "2026-27",
    categories: [CAT_I, CAT_II, ITEW],
    quantities: QUANTITIES,
    certificates: approved,
    rules: RULES,
    today: d("2026-10-01"),
  });
}

describe("isHeld", () => {
  it("holds unapproved certificates with an open high flag only", () => {
    expect(isHeld({ status: "PENDING_APPROVAL", openFlags: [{ type: "DUPLICATE_NUMBER", severity: "HIGH" }] })).toBe(true);
    expect(isHeld({ status: "DRAFT", openFlags: [{ type: "DUPLICATE_NUMBER", severity: "HIGH" }] })).toBe(true);
    expect(isHeld({ status: "PENDING_APPROVAL", openFlags: [{ type: "PRICE_OUTLIER", severity: "MEDIUM" }] })).toBe(false);
    expect(isHeld({ status: "APPROVED", openFlags: [{ type: "DUPLICATE_NUMBER", severity: "HIGH" }] })).toBe(false);
    expect(isHeld({ status: "REJECTED", openFlags: [{ type: "DUPLICATE_NUMBER", severity: "HIGH" }] })).toBe(false);
  });
});

describe("buildImpactSummary", () => {
  const summary = buildImpactSummary({ compliance: compliance(), certificates: CERTIFICATES });

  it("sorts every certificate into exactly one bucket", () => {
    expect(summary.verifiedRecyclingKg).toBe(400 + 200 + 30);
    expect(summary.verifiedEolKg).toBe(100);
    expect(summary.verifiedKg).toBe(730);
    expect(summary.heldKg).toBe(250 + 120);
    expect(summary.heldCount).toBe(2);
    expect(summary.pendingKg).toBe(50);
    expect(summary.pendingCount).toBe(1);
    expect(summary.rejectedKg).toBe(75);
    expect(summary.rejectedCount).toBe(1);
    const total = CERTIFICATES.reduce((s, c) => s + c.quantityKg, 0);
    expect(summary.verifiedKg + summary.heldKg + summary.pendingKg + summary.rejectedKg).toBe(total);
  });

  it("takes placed-on-market and targets from the engine and reports the gap to verified tonnes", () => {
    expect(summary.placedOnMarketKg).toBe(1200 + 800);
    expect(summary.targetKg).toBe(1500);
    // Cat I: target 1,000 − verified 500 = 500; Cat II: target 500 − verified 200 = 300.
    // ITEW has a certificate but no material data, so the engine gives it a line without a target.
    expect(summary.gapKg).toBe(800);
    expect(summary.rows.map((r) => [r.category.code, r.targetKg, r.verifiedKg, r.gapKg, r.status])).toEqual([
      ["PLASTIC_CAT_I", 1000, 500, 500, "ON_TRACK"], // 50% fulfilled at 50% of the year
      ["PLASTIC_CAT_II", 500, 200, 300, "BEHIND"],
      ["EWASTE_ITEW", 0, 30, 0, "NO_OBLIGATION"],
    ]);
    expect(summary.verifiedShareOfPlaced).toBeCloseTo(730 / 2000, 6);
    expect(summary.targetCoverage).toBeCloseTo(700 / 1500, 6);
    expect(summary.heldShareOfClaims).toBeCloseTo(370 / (730 + 370 + 50 + 75), 6);
  });

  it("carries recycled content through", () => {
    expect(summary.recycledContentRequiredKg).toBe(360); // 30% of 1,200 kg
    expect(summary.recycledContentActualKg).toBe(300);
  });

  it("groups by waste stream", () => {
    expect(summary.streams).toEqual([
      { stream: "PLASTIC", placedOnMarketKg: 2000, targetKg: 1500, verifiedKg: 700, gapKg: 800 },
      { stream: "EWASTE", placedOnMarketKg: 0, targetKg: 0, verifiedKg: 30, gapKg: 0 },
    ]);
  });

  it("counts open flags per certificate, most severe first", () => {
    expect(summary.flagCounts).toEqual([
      { type: "CAPACITY_EXCEEDED", severity: "HIGH", count: 1 },
      { type: "DUPLICATE_CROSS_TENANT", severity: "HIGH", count: 1 },
      { type: "UNVERIFIED_RECYCLER", severity: "MEDIUM", count: 1 },
      { type: "PRICE_OUTLIER", severity: "LOW", count: 1 },
    ]);
  });

  it("ignores flags on approved or rejected certificates", () => {
    const rows = [cert({ status: "APPROVED", openFlags: [{ type: "DUPLICATE_NUMBER", severity: "HIGH" }] }), cert({ status: "REJECTED", openFlags: [{ type: "DUPLICATE_NUMBER", severity: "HIGH" }] })];
    expect(countOpenFlags(rows)).toEqual([]);
  });

  it("is empty but well-formed without any data", () => {
    const empty = buildImpactSummary({ compliance: compliance([]), certificates: [] });
    expect(empty.verifiedKg).toBe(0);
    expect(empty.heldShareOfClaims).toBeNull();
    expect(empty.flagCounts).toEqual([]);
    expect(empty.rows.length).toBe(2); // categories with material data still get rows
  });
});

describe("impactHeadline", () => {
  it("summarises placed, verified and held in one sentence", () => {
    const summary = buildImpactSummary({ compliance: compliance(), certificates: CERTIFICATES });
    expect(impactHeadline(summary)).toBe("2 t placed on market in FY 2026-27 · 0.7 t verifiably recycled (37%) · 0.4 t of claimed recycling held back by checks");
  });

  it("says so when there is nothing yet", () => {
    const empty = buildImpactSummary({
      compliance: calculateCompliance({ financialYear: "2026-27", categories: [CAT_I], quantities: [], certificates: [], rules: RULES, today: d("2026-10-01") }),
      certificates: [],
    });
    expect(impactHeadline(empty)).toBe("No material placed on market in FY 2026-27 yet.");
  });
});
