/** Mirrors the Prisma `Plan` enum; kept here so domain code has no Prisma dependency. */
export const PLAN_IDS = ["STARTER", "GROWTH", "ENTERPRISE"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export type UsageKey = "members" | "gstins" | "wasteStreams" | "aiExtractions";
export type Usage = Record<UsageKey, number>;

/** `null` = unlimited, `0` = not included in the plan. */
export type PlanLimits = Record<UsageKey, number | null>;

/**
 * The limits advertised on the pricing page (src/lib/pricing.ts — keep both in step).
 * They are informational: usage is shown against them, nothing is blocked yet.
 */
export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  STARTER: { members: 3, gstins: 2, wasteStreams: 1, aiExtractions: 0 },
  GROWTH: { members: 15, gstins: null, wasteStreams: 3, aiExtractions: 500 },
  ENTERPRISE: { members: null, gstins: null, wasteStreams: null, aiExtractions: null },
};

export const USAGE_LABELS: Record<UsageKey, string> = {
  members: "Team members",
  gstins: "GSTINs",
  wasteStreams: "Waste streams",
  aiExtractions: "AI extractions this FY",
};

/** Usage at or above this share of a limit is "near" it. */
export const NEAR_LIMIT_SHARE = 0.8;

export type UsageStatus = "OK" | "NEAR" | "OVER" | "NOT_INCLUDED" | "UNLIMITED";
export type UsageLine = { key: UsageKey; label: string; used: number; limit: number | null; status: UsageStatus };

export function usageStatus(used: number, limit: number | null): UsageStatus {
  if (limit === null) return "UNLIMITED";
  if (limit === 0) return used > 0 ? "OVER" : "NOT_INCLUDED";
  if (used > limit) return "OVER";
  if (used >= limit * NEAR_LIMIT_SHARE) return "NEAR";
  return "OK";
}

export function planUsage(plan: PlanId, used: Usage): UsageLine[] {
  const limits = PLAN_LIMITS[plan];
  return (Object.keys(USAGE_LABELS) as UsageKey[]).map((key) => ({
    key,
    label: USAGE_LABELS[key],
    used: used[key],
    limit: limits[key],
    status: usageStatus(used[key], limits[key]),
  }));
}

/** The smallest plan whose limits cover this usage (Enterprise covers everything). */
export function smallestFittingPlan(used: Usage): PlanId {
  return PLAN_IDS.find((plan) => planUsage(plan, used).every((line) => line.status !== "OVER")) ?? "ENTERPRISE";
}
