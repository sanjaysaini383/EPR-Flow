/**
 * Waste impact summary — the numbers that say whether EPR is actually working for an
 * organisation, as opposed to whether its paperwork is in order:
 *
 *   placed on market   what went out to consumers this FY (will become waste)
 *   target             what the rules say must be taken back and processed
 *   verified           recycling / end-of-life certificates that passed the fraud checks and
 *                      were approved — the only tonnes that count
 *   held               claimed recycling the checks stopped: certificates with an open HIGH
 *                      flag (duplicate, double-sold, over-capacity, suspended recycler, …)
 *   pending            claims still being reviewed, with no high-severity flag
 *   rejected           claims a reviewer turned down
 *   gap                target − verified: waste that still has no proven destination
 *
 * Pure and unit-tested. Every quantity is kilograms; the UI formats tonnes.
 */
import type { ComplianceResult, ObligationLine } from "../obligations/calculate";

export type ImpactCertificateRow = {
  categoryId: string;
  type: "RECYCLING" | "END_OF_LIFE";
  status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
  quantityKg: number;
  /** Flags still open on the certificate. */
  openFlags: { type: string; severity: "LOW" | "MEDIUM" | "HIGH" }[];
};

export type ImpactBuckets = {
  verifiedRecyclingKg: number;
  verifiedEolKg: number;
  verifiedKg: number;
  heldKg: number;
  heldCount: number;
  pendingKg: number;
  pendingCount: number;
  rejectedKg: number;
  rejectedCount: number;
};

export type ImpactCategoryRow = ImpactBuckets & {
  category: ObligationLine["category"];
  placedOnMarketKg: number;
  targetKg: number;
  gapKg: number;
  status: ObligationLine["status"];
};

export type ImpactStreamRow = {
  stream: string;
  placedOnMarketKg: number;
  targetKg: number;
  verifiedKg: number;
  gapKg: number;
};

export type FlagCount = { type: string; severity: "LOW" | "MEDIUM" | "HIGH"; count: number };

export type ImpactSummary = ImpactBuckets & {
  financialYear: string;
  fyProgress: number;
  placedOnMarketKg: number;
  targetKg: number;
  gapKg: number;
  /** verified ÷ placed on market this FY; null when nothing was placed. */
  verifiedShareOfPlaced: number | null;
  /** verified ÷ target, each category capped at 100%; null without a target. */
  targetCoverage: number | null;
  /** held ÷ (held + verified + pending + rejected); null without claims. */
  heldShareOfClaims: number | null;
  recycledContentRequiredKg: number;
  recycledContentActualKg: number;
  flagCounts: FlagCount[];
  rows: ImpactCategoryRow[];
  streams: ImpactStreamRow[];
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function isHeld(row: Pick<ImpactCertificateRow, "status" | "openFlags">): boolean {
  return (row.status === "DRAFT" || row.status === "PENDING_APPROVAL") && row.openFlags.some((f) => f.severity === "HIGH");
}

function bucket(rows: ImpactCertificateRow[]): ImpactBuckets {
  const approved = rows.filter((r) => r.status === "APPROVED");
  const held = rows.filter(isHeld);
  const pending = rows.filter((r) => (r.status === "DRAFT" || r.status === "PENDING_APPROVAL") && !isHeld(r));
  const rejected = rows.filter((r) => r.status === "REJECTED");
  const kg = (xs: ImpactCertificateRow[]) => round3(sum(xs.map((r) => r.quantityKg)));
  const verifiedRecyclingKg = kg(approved.filter((r) => r.type === "RECYCLING"));
  const verifiedEolKg = kg(approved.filter((r) => r.type === "END_OF_LIFE"));
  return {
    verifiedRecyclingKg,
    verifiedEolKg,
    verifiedKg: round3(verifiedRecyclingKg + verifiedEolKg),
    heldKg: kg(held),
    heldCount: held.length,
    pendingKg: kg(pending),
    pendingCount: pending.length,
    rejectedKg: kg(rejected),
    rejectedCount: rejected.length,
  };
}

const SEVERITY_ORDER: Record<FlagCount["severity"], number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/** Open flags grouped by type, most severe first. Counts certificates, not flags per certificate. */
export function countOpenFlags(rows: ImpactCertificateRow[]): FlagCount[] {
  const counts = new Map<string, FlagCount>();
  for (const row of rows) {
    if (row.status === "APPROVED" || row.status === "REJECTED") continue;
    for (const flag of row.openFlags) {
      const key = `${flag.type}:${flag.severity}`;
      const entry = counts.get(key) ?? { type: flag.type, severity: flag.severity, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.count - a.count || a.type.localeCompare(b.type));
}

export function buildImpactSummary(input: { compliance: ComplianceResult; certificates: ImpactCertificateRow[] }): ImpactSummary {
  const { compliance, certificates } = input;
  const rows: ImpactCategoryRow[] = compliance.lines.map((line) => {
    const own = certificates.filter((c) => c.categoryId === line.category.id);
    const buckets = bucket(own);
    return {
      category: line.category,
      placedOnMarketKg: line.currentYearKg,
      targetKg: line.targetKg,
      gapKg: round3(Math.max(0, line.targetKg - buckets.verifiedKg)),
      status: line.status,
      ...buckets,
    };
  });

  // Totals come from every certificate, so a claim in a category without a target line still counts.
  const totals = bucket(certificates);
  const placedOnMarketKg = round3(sum(rows.map((r) => r.placedOnMarketKg)));
  const targetKg = compliance.totals.targetKg;
  const gapKg = round3(sum(rows.map((r) => r.gapKg)));
  const claimsKg = totals.heldKg + totals.verifiedKg + totals.pendingKg + totals.rejectedKg;

  const streamMap = new Map<string, ImpactStreamRow>();
  for (const r of rows) {
    const s = streamMap.get(r.category.stream) ?? { stream: r.category.stream, placedOnMarketKg: 0, targetKg: 0, verifiedKg: 0, gapKg: 0 };
    s.placedOnMarketKg = round3(s.placedOnMarketKg + r.placedOnMarketKg);
    s.targetKg = round3(s.targetKg + r.targetKg);
    s.verifiedKg = round3(s.verifiedKg + r.verifiedKg);
    s.gapKg = round3(s.gapKg + r.gapKg);
    streamMap.set(r.category.stream, s);
  }

  return {
    financialYear: compliance.financialYear,
    fyProgress: compliance.fyProgress,
    placedOnMarketKg,
    targetKg,
    gapKg,
    verifiedShareOfPlaced: placedOnMarketKg > 0 ? totals.verifiedKg / placedOnMarketKg : null,
    targetCoverage: compliance.score,
    heldShareOfClaims: claimsKg > 0 ? totals.heldKg / claimsKg : null,
    recycledContentRequiredKg: round3(sum(compliance.lines.map((l) => l.recycledContentRequiredKg))),
    recycledContentActualKg: round3(sum(compliance.lines.map((l) => l.recycledContentActualKg))),
    flagCounts: countOpenFlags(certificates),
    rows,
    streams: [...streamMap.values()],
    ...totals,
  };
}

const t = (kg: number) => `${(kg / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} t`;
const pct = (share: number) => `${Math.round(share * 100)}%`;

/** One sentence for dashboards and reports: what went out, what came back verified, what the checks stopped. */
export function impactHeadline(s: ImpactSummary): string {
  if (s.placedOnMarketKg === 0 && s.verifiedKg === 0 && s.heldKg === 0) {
    return `No material placed on market in FY ${s.financialYear} yet.`;
  }
  const parts = [`${t(s.placedOnMarketKg)} placed on market in FY ${s.financialYear}`];
  parts.push(
    s.verifiedShareOfPlaced === null ? `${t(s.verifiedKg)} verifiably recycled` : `${t(s.verifiedKg)} verifiably recycled (${pct(s.verifiedShareOfPlaced)})`,
  );
  if (s.heldKg > 0) parts.push(`${t(s.heldKg)} of claimed recycling held back by checks`);
  return parts.join(" · ");
}

/** Human labels for flag types, shared by the impact page and reports. */
export const FLAG_LABELS: Record<string, string> = {
  DUPLICATE_NUMBER: "Certificate number used twice in your organisation",
  DUPLICATE_CROSS_TENANT: "Certificate number already claimed by another company",
  DUPLICATE_FILE: "Same document attached to another certificate",
  UNVERIFIED_RECYCLER: "Recycler not verified",
  CAPACITY_EXCEEDED: "Recycler's certificates exceed its registered capacity",
  SUSPICIOUS_DATE: "Impossible or out-of-period dates",
  PRICE_OUTLIER: "Price far from the market median",
  CATEGORY_MISMATCH: "Recycler not registered for this category",
};
