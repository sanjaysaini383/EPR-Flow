import { LeafIcon } from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import type { ImpactSummary } from "@/lib/domain/impact/summary";
import { formatTonnes } from "@/lib/domain/units";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

const SEGMENTS = [
  { key: "verifiedKg", label: "Verifiably recycled", className: "bg-primary" },
  { key: "pendingKg", label: "Under review", className: "bg-muted-foreground/40" },
  { key: "heldKg", label: "Held back by checks", className: "bg-status-critical" },
  { key: "rejectedKg", label: "Rejected", className: "bg-status-serious/70" },
] as const;

/**
 * One bar for the year's recycling claims, scaled to the target (or the claims, whichever is
 * larger): what has been verified, what is still being reviewed, what the checks stopped and
 * what a reviewer turned down. The tick marks the target.
 */
export function ClaimsBar({ summary }: { summary: ImpactSummary }) {
  const claimsKg = SEGMENTS.reduce((s, seg) => s + summary[seg.key], 0);
  const scale = Math.max(summary.targetKg, claimsKg, 1);
  const targetLeft = summary.targetKg > 0 ? (summary.targetKg / scale) * 100 : null;
  const label = SEGMENTS.map((seg) => `${seg.label} ${formatTonnes(summary[seg.key])}`).join(", ") + (summary.targetKg > 0 ? `; target ${formatTonnes(summary.targetKg)}` : "");

  return (
    <div className="grid gap-3">
      <div className="relative py-2">
        <div role="img" aria-label={label} className="flex h-5 overflow-hidden rounded-full bg-muted">
          {SEGMENTS.map((seg) =>
            summary[seg.key] > 0 ? (
              <div key={seg.key} className={cn("h-full", seg.className)} style={{ width: `${(summary[seg.key] / scale) * 100}%`, minWidth: 4 }} title={`${seg.label}: ${formatTonnes(summary[seg.key])}`} />
            ) : null,
          )}
        </div>
        {targetLeft !== null && (
          <div className="absolute top-0 h-9 w-0.5 rounded-full bg-foreground/70" style={{ left: `calc(${targetLeft}% - 1px)` }} aria-hidden />
        )}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        {SEGMENTS.map((seg) => (
          <li key={seg.key} className="inline-flex items-center gap-1.5">
            <span className={cn("h-2 w-4 rounded-full", seg.className)} aria-hidden /> {seg.label}{" "}
            <span className="font-medium text-foreground tabular-nums">{formatTonnes(summary[seg.key])}</span>
          </li>
        ))}
        {targetLeft !== null && (
          <li className="inline-flex items-center gap-1.5">
            <span className="h-3 w-0.5 rounded-full bg-foreground/70" aria-hidden /> Target{" "}
            <span className="font-medium text-foreground tabular-nums">{formatTonnes(summary.targetKg)}</span>
          </li>
        )}
      </ul>
    </div>
  );
}

/** Compact strip for the dashboard: the four impact numbers, linking to the full page. */
export function ImpactStrip({ summary, href }: { summary: ImpactSummary; href: string }) {
  const stats = [
    { label: "Placed on market", value: formatTonnes(summary.placedOnMarketKg), hint: "will become waste" },
    {
      label: "Verifiably recycled",
      value: formatTonnes(summary.verifiedKg),
      hint: summary.verifiedShareOfPlaced === null ? "approved certificates" : `${formatPercent(summary.verifiedShareOfPlaced)} of what went out`,
      emphasis: true,
    },
    { label: "Held back by checks", value: formatTonnes(summary.heldKg), hint: `${summary.heldCount} flagged claim${summary.heldCount === 1 ? "" : "s"}`, warn: summary.heldKg > 0 },
    { label: "Still unproven", value: formatTonnes(summary.gapKg), hint: `of ${formatTonnes(summary.targetKg)} target` },
  ];
  return (
    <Link href={href} className="rounded-xl transition-shadow hover:shadow-md">
      <Card className="gap-3 bg-brand-soft/30">
        <CardHeader>
          <CardDescription className="flex items-center gap-2">
            <LeafIcon className="size-4 text-primary" aria-hidden /> Waste impact · FY {summary.financialYear}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">{s.label}</dt>
                <dd className={cn("text-xl font-semibold tabular-nums", s.emphasis && "text-primary", s.warn && "text-status-critical")}>{s.value}</dd>
                <dd className="text-xs text-muted-foreground">{s.hint}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </Link>
  );
}
