import { CheckIcon, CircleAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrgContext } from "@/lib/auth/session";
import { financialYearOf, parseFinancialYear } from "@/lib/domain/financial-year";
import { planUsage, smallestFittingPlan, type PlanId, type UsageLine } from "@/lib/domain/plans";
import { PLANS, planName } from "@/lib/pricing";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Plan & usage" };

const STATUS: Record<UsageLine["status"], { label: string; className: string; bar: string }> = {
  OK: { label: "Within plan", className: "border-status-good/50 text-status-good", bar: "bg-primary" },
  NEAR: { label: "Near limit", className: "border-status-warning/60", bar: "bg-status-warning" },
  OVER: { label: "Over limit", className: "border-status-critical/60 text-status-critical", bar: "bg-status-critical" },
  NOT_INCLUDED: { label: "Not included", className: "", bar: "" },
  UNLIMITED: { label: "Unlimited", className: "", bar: "" },
};

function describeLimit(line: UsageLine) {
  if (line.limit === null) return `${line.used} · no limit`;
  if (line.limit === 0) return line.used > 0 ? `${line.used} · not in this plan` : "Not in this plan";
  return `${line.used} of ${line.limit}`;
}

export default async function PlanUsagePage({ params }: PageProps<"/o/[orgSlug]/settings/plan">) {
  const { orgSlug } = await params;
  const { db, org, can } = await getOrgContext(orgSlug);

  const fy = financialYearOf(new Date());
  const { startYear } = parseFinancialYear(fy);
  const [members, gstins, aiExtractions] = await Promise.all([
    db.membership.count(),
    db.gstRegistration.count({ where: { archivedAt: null } }),
    db.extraction.count({ where: { createdAt: { gte: new Date(Date.UTC(startYear, 3, 1)), lt: new Date(Date.UTC(startYear + 1, 3, 1)) } } }),
  ]);
  const used = { members, gstins, wasteStreams: org.wasteStreams.length, aiExtractions };

  const plan = org.plan as PlanId;
  const spec = PLANS.find((p) => p.id === plan)!;
  const lines = planUsage(plan, used);
  const over = lines.filter((l) => l.status === "OVER");
  const fits = smallestFittingPlan(used);
  const contact = `mailto:sales@eprflow.in?subject=${encodeURIComponent(`Plan change for ${org.name}`)}`;

  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeader title="Plan & usage" description={`What ${org.name} uses against the limits of its plan, FY ${fy}.`} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {spec.name} plan <Badge variant="secondary">Current</Badge>
          </CardTitle>
          <CardDescription>{spec.tagline}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <p>
            <span className="text-2xl font-semibold tracking-tight">{spec.price}</span>{" "}
            <span className="text-muted-foreground">{spec.period}</span>
          </p>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {spec.features.map((f) => (
              <li key={f} className="flex items-start gap-2">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                {f}
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            Online billing is not connected yet; plan changes are made by the EPRFlow team.{" "}
            {can("org.manage") ? (
              <a href={contact} className="font-medium text-foreground underline-offset-4 hover:underline">
                Ask for a plan change
              </a>
            ) : (
              "Ask an admin of this organization to request a change."
            )}{" "}
            ·{" "}
            <Link href="/pricing" className="font-medium text-foreground underline-offset-4 hover:underline">
              Compare plans
            </Link>
          </p>
        </CardContent>
      </Card>

      {over.length > 0 && (
        <Alert className="border-status-warning/50">
          <CircleAlertIcon className="text-status-warning" />
          <AlertTitle>Usage is above the {spec.name} plan</AlertTitle>
          <AlertDescription>
            {over.map((l) => `${l.label}: ${describeLimit(l)}`).join(" · ")}. Nothing is blocked; the {planName(fits)} plan covers your current usage.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Usage</CardTitle>
          <CardDescription>Members and active GSTINs right now; AI extractions since 1 April.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-5">
            {lines.map((line) => {
              const status = STATUS[line.status];
              const share = line.limit ? Math.min(1, line.used / line.limit) : 0;
              return (
                <li key={line.key} className="grid gap-2">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium">{line.label}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-muted-foreground tabular-nums">{describeLimit(line)}</span>
                      <Badge variant="outline" className={status.className}>
                        {status.label}
                      </Badge>
                    </span>
                  </div>
                  {line.limit !== null && line.limit > 0 && (
                    <div
                      role="img"
                      aria-label={`${line.label}: ${line.used} of ${line.limit}`}
                      className="h-2 overflow-hidden rounded-full bg-muted"
                    >
                      <div className={cn("h-full rounded-full", status.bar)} style={{ width: `${share * 100}%`, minWidth: line.used > 0 ? 6 : 0 }} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
