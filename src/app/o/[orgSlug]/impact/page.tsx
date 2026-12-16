import { CircleAlertIcon, FileCheck2Icon, InfoIcon, ShieldCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { FySelect } from "@/components/app/fy-select";
import { PageHeader } from "@/components/app/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/features/compliance/components/status-badge";
import { computeCompliance, syncCompliance } from "@/features/compliance/service";
import { ClaimsBar } from "@/features/impact/components";
import { computeImpact } from "@/features/impact/service";
import { getOrgContext } from "@/lib/auth/session";
import { financialYearOf, isFinancialYear, recentFinancialYears } from "@/lib/domain/financial-year";
import { FLAG_LABELS, impactHeadline } from "@/lib/domain/impact/summary";
import { formatTonnes } from "@/lib/domain/units";
import { formatInr, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Waste impact" };

const short = (name: string) => name.split(" – ")[0];
const STREAM_LABELS: Record<string, string> = { PLASTIC: "Plastic packaging", EWASTE: "E-waste", BATTERY: "Batteries" };
const SEVERITY_TONE: Record<string, string> = { HIGH: "border-status-critical/50 text-status-critical", MEDIUM: "border-status-warning/60", LOW: "" };

const MEASURES = [
  { term: "Placed on market", meaning: "Everything you introduced this financial year — every tonne of it will become waste." },
  { term: "Target", meaning: "What the regulation rules say must be taken back and processed, computed from your own data." },
  { term: "Verifiably recycled", meaning: "Recycling and end-of-life certificates that passed every fraud check and were approved by an admin. Nothing else counts." },
  { term: "Held back by checks", meaning: "Claimed recycling with an open high-severity flag — a number already used elsewhere, a recycler over its capacity or suspended, an identical document. It cannot be approved until the flag is resolved." },
  { term: "Still unproven", meaning: "Target minus verified tonnes: waste that has no proven destination yet, and what Environmental Compensation would cost if it stays that way." },
];

export default async function ImpactPage({ params, searchParams }: PageProps<"/o/[orgSlug]/impact">) {
  const { orgSlug } = await params;
  const { fy: rawFy } = await searchParams;
  const { db, org } = await getOrgContext(orgSlug);
  const base = `/o/${org.slug}`;

  const currentFy = financialYearOf(new Date());
  const fy = typeof rawFy === "string" && isFinancialYear(rawFy) ? rawFy : currentFy;
  const years = recentFinancialYears(new Date(), 4);
  const compliance = await computeCompliance(db, org, fy);
  const summary = await computeImpact(db, compliance);
  if (fy === currentFy) after(() => syncCompliance(db, org, compliance));

  const hasData = summary.placedOnMarketKg > 0 || summary.verifiedKg > 0 || summary.heldKg > 0 || summary.pendingKg > 0;
  const eolCapped = summary.verifiedKg - compliance.totals.fulfilledKg;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Waste impact"
        description={`FY ${fy} in tonnes: what went out, what came back verifiably recycled, and what the checks stopped from being counted.`}
        actions={<FySelect years={years} value={fy} />}
      />

      {compliance.unverifiedRules.length > 0 && (
        <Alert className="border-status-warning/50">
          <CircleAlertIcon className="text-status-warning" />
          <AlertTitle>Placeholder regulation values</AlertTitle>
          <AlertDescription>
            Targets below use {compliance.unverifiedRules.length} rule value(s) not yet verified against the latest CPCB notification. Tonnes placed on market and
            verified are your own data and are not affected.
          </AlertDescription>
        </Alert>
      )}

      {!hasData ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No material placed on market or certificates for FY {fy} yet. Add material entries and record certificates to measure your impact.
          </CardContent>
        </Card>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{impactHeadline(summary)}</p>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              label="Verifiably recycled"
              value={formatTonnes(summary.verifiedKg)}
              hint={
                summary.verifiedShareOfPlaced === null
                  ? `Recycling ${formatTonnes(summary.verifiedRecyclingKg)} · end-of-life ${formatTonnes(summary.verifiedEolKg)}`
                  : `${formatPercent(summary.verifiedShareOfPlaced)} of what you placed on market · recycling ${formatTonnes(summary.verifiedRecyclingKg)}, end-of-life ${formatTonnes(summary.verifiedEolKg)}`
              }
              emphasis
            />
            <Tile label="Placed on market" value={formatTonnes(summary.placedOnMarketKg)} hint="Will become waste this year" />
            <Tile
              label="Held back by checks"
              value={formatTonnes(summary.heldKg)}
              hint={summary.heldCount === 0 ? "No claim has an open high-severity flag" : `${summary.heldCount} claim${summary.heldCount === 1 ? "" : "s"} with a high-severity flag — not counted`}
              tone={summary.heldKg > 0 ? "critical" : undefined}
            />
            <Tile
              label="Still unproven"
              value={formatTonnes(summary.gapKg)}
              hint={`of ${formatTonnes(summary.targetKg)} target · EC risk ${formatInr(compliance.totals.estimatedEcInr)}`}
              tone={summary.gapKg > 0 && compliance.fyProgress > 0.75 ? "warning" : undefined}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Where this year&apos;s recycling claims stand</CardTitle>
              <CardDescription>
                Only the green part counts towards your obligation. Claims the checks held back stay out until the flag is resolved or the certificate is withdrawn.
              </CardDescription>
              <CardAction>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`${base}/certificates`}>
                    Certificates <FileCheck2Icon />
                  </Link>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              <ClaimsBar summary={summary} />
              {eolCapped > 0.5 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  {formatTonnes(eolCapped)} of approved end-of-life certificates exceed the share of the target that end-of-life processing may cover, so they are not counted
                  towards the obligation.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>By material category</CardTitle>
              <CardDescription>Placed on market this year, the target it generates, and what has been proven so far.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Placed on market</TableHead>
                    <TableHead className="text-right">Target</TableHead>
                    <TableHead className="text-right">Verified</TableHead>
                    <TableHead className="text-right">Held</TableHead>
                    <TableHead className="text-right">Under review</TableHead>
                    <TableHead className="text-right">Rejected</TableHead>
                    <TableHead className="text-right">Still unproven</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.rows.map((r) => (
                    <TableRow key={r.category.id}>
                      <TableCell className="font-medium">
                        {short(r.category.name)}
                        <div className="text-xs font-normal text-muted-foreground">{STREAM_LABELS[r.category.stream] ?? r.category.stream}</div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatTonnes(r.placedOnMarketKg)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTonnes(r.targetKg)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatTonnes(r.verifiedKg)}
                        <div className="text-xs text-muted-foreground">
                          R {formatTonnes(r.verifiedRecyclingKg)} · EoL {formatTonnes(r.verifiedEolKg)}
                        </div>
                      </TableCell>
                      <TableCell className={cn("text-right tabular-nums", r.heldKg > 0 && "text-status-critical")}>{r.heldKg > 0 ? formatTonnes(r.heldKg) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.pendingKg > 0 ? formatTonnes(r.pendingKg) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.rejectedKg > 0 ? formatTonnes(r.rejectedKg) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTonnes(r.gapKg)}</TableCell>
                      <TableCell>
                        <StatusBadge status={r.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell>Total</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTonnes(summary.placedOnMarketKg)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTonnes(summary.targetKg)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTonnes(summary.verifiedKg)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTonnes(summary.heldKg)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTonnes(summary.pendingKg)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTonnes(summary.rejectedKg)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTonnes(summary.gapKg)}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              </Table>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheckIcon className="size-4 text-primary" /> What the checks caught
                </CardTitle>
                <CardDescription>Open flags on this year&apos;s unapproved certificates. High-severity flags block approval.</CardDescription>
              </CardHeader>
              <CardContent>
                {summary.flagCounts.length === 0 ? (
                  <p className="py-4 text-sm text-muted-foreground">No open flags. Every claim this year has passed the checks or been resolved.</p>
                ) : (
                  <ul className="grid gap-2">
                    {summary.flagCounts.map((f) => (
                      <li key={`${f.type}:${f.severity}`} className="flex items-center justify-between gap-3 text-sm">
                        <span>{FLAG_LABELS[f.type] ?? f.type}</span>
                        <span className="flex shrink-0 items-center gap-2">
                          <Badge variant="outline" className={SEVERITY_TONE[f.severity]}>
                            {f.severity.toLowerCase()}
                          </Badge>
                          <span className="tabular-nums text-muted-foreground">
                            {f.count} certificate{f.count === 1 ? "" : "s"}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {summary.heldShareOfClaims !== null && summary.heldKg > 0 && (
                  <p className="mt-4 text-xs text-muted-foreground">
                    {formatPercent(summary.heldShareOfClaims)} of the tonnes claimed this year are held back. Without these checks they would have been counted as recycled.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <InfoIcon className="size-4 text-primary" /> How impact is measured
                </CardTitle>
                <CardDescription>Every figure on this page is computed from your records; none is estimated.</CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-3 text-sm">
                  {MEASURES.map((m) => (
                    <div key={m.term} className="grid gap-0.5">
                      <dt className="font-medium">{m.term}</dt>
                      <dd className="text-muted-foreground">{m.meaning}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          </div>

          {summary.recycledContentRequiredKg > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Recycled content in this year&apos;s packaging</CardTitle>
                <CardDescription>Material that did not need to be made from virgin plastic.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-baseline gap-x-6 gap-y-2 text-sm">
                <span className="text-2xl font-semibold tabular-nums">{formatTonnes(summary.recycledContentActualKg)}</span>
                <span className="text-muted-foreground">
                  reported, against {formatTonnes(summary.recycledContentRequiredKg)} required ({formatPercent(summary.recycledContentActualKg / summary.recycledContentRequiredKg)})
                </span>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Tile({ label, value, hint, emphasis, tone }: { label: string; value: string; hint: string; emphasis?: boolean; tone?: "critical" | "warning" }) {
  return (
    <Card className={cn("gap-2", emphasis && "bg-brand-soft/40")}>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className={cn(emphasis ? "text-3xl" : "text-2xl", "tabular-nums", tone === "critical" && "text-status-critical", tone === "warning" && "text-status-warning")}>
          {value}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{hint}</CardContent>
    </Card>
  );
}
