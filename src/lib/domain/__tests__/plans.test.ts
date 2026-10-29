import { describe, expect, it } from "vitest";
import { PLAN_IDS, PLAN_LIMITS, planUsage, smallestFittingPlan, usageStatus, type Usage } from "../plans";

const usage = (u: Partial<Usage> = {}): Usage => ({ members: 1, gstins: 1, wasteStreams: 1, aiExtractions: 0, ...u });

describe("usageStatus", () => {
  it("is near from 80% of the limit and over only above it", () => {
    expect(usageStatus(1, 3)).toBe("OK");
    expect(usageStatus(3, 3)).toBe("NEAR");
    expect(usageStatus(399, 500)).toBe("OK");
    expect(usageStatus(400, 500)).toBe("NEAR");
    expect(usageStatus(4, 3)).toBe("OVER");
  });

  it("treats null as unlimited and 0 as not included", () => {
    expect(usageStatus(10_000, null)).toBe("UNLIMITED");
    expect(usageStatus(0, 0)).toBe("NOT_INCLUDED");
    expect(usageStatus(2, 0)).toBe("OVER");
  });
});

describe("planUsage", () => {
  it("lists every limit of the plan in a fixed order", () => {
    const lines = planUsage("STARTER", usage({ members: 4, gstins: 2 }));
    expect(lines.map((l) => [l.key, l.status])).toEqual([
      ["members", "OVER"],
      ["gstins", "NEAR"],
      ["wasteStreams", "NEAR"],
      ["aiExtractions", "NOT_INCLUDED"],
    ]);
    expect(lines[0]).toMatchObject({ label: "Team members", used: 4, limit: 3 });
  });

  it("never reports Enterprise as over", () => {
    const big = usage({ members: 500, gstins: 80, wasteStreams: 3, aiExtractions: 20_000 });
    expect(planUsage("ENTERPRISE", big).every((l) => l.status === "UNLIMITED")).toBe(true);
  });
});

describe("smallestFittingPlan", () => {
  it("picks the cheapest plan that covers the usage", () => {
    expect(smallestFittingPlan(usage())).toBe("STARTER");
    expect(smallestFittingPlan(usage({ gstins: 3 }))).toBe("GROWTH");
    expect(smallestFittingPlan(usage({ aiExtractions: 1 }))).toBe("GROWTH");
    expect(smallestFittingPlan(usage({ members: 16 }))).toBe("ENTERPRISE");
  });

  it("plans only grow: each limit is at least the previous plan's", () => {
    for (let i = 1; i < PLAN_IDS.length; i++) {
      const prev = PLAN_LIMITS[PLAN_IDS[i - 1]];
      const next = PLAN_LIMITS[PLAN_IDS[i]];
      for (const key of Object.keys(prev) as (keyof typeof prev)[]) {
        expect(next[key] === null || (prev[key] !== null && next[key] >= prev[key])).toBe(true);
      }
    }
  });
});
