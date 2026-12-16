import "server-only";
import type { TenantDb } from "@/lib/db/tenant";
import { buildImpactSummary, type ImpactSummary } from "@/lib/domain/impact/summary";
import type { ComplianceResult } from "@/lib/domain/obligations/calculate";

/**
 * Loads this FY's certificates with their open flags and builds the impact summary.
 * Read-only; reuses the compliance result the page already computed.
 */
export async function computeImpact(db: TenantDb, compliance: ComplianceResult): Promise<ImpactSummary> {
  const certificates = await db.certificate.findMany({
    where: { deletedAt: null, financialYear: compliance.financialYear },
    select: {
      categoryId: true,
      type: true,
      status: true,
      quantityKg: true,
      flags: { where: { status: "OPEN" }, select: { type: true, severity: true } },
    },
  });
  return buildImpactSummary({
    compliance,
    certificates: certificates.map((c) => ({
      categoryId: c.categoryId,
      type: c.type,
      status: c.status,
      quantityKg: Number(c.quantityKg),
      openFlags: c.flags,
    })),
  });
}
