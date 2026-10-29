import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { prisma } from "@/lib/db/client";
import type { PlanId } from "@/lib/domain/plans";
import { AdminNav } from "../admin-nav";
import { PlanSelect } from "./plan-select";

export const metadata: Metadata = { title: "Organizations — Admin" };

const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });

export default async function AdminOrganizationsPage() {
  const orgs = await prisma.organization.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, slug: true, plan: true, createdAt: true, _count: { select: { memberships: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="grid gap-6">
      <AdminNav />
      <PageHeader
        title="Organizations"
        description={`${orgs.length} active organisation(s). Online billing is not connected, so plans are set here; each change is recorded in that organisation's audit log.`}
      />
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Organization</TableHead>
                <TableHead>Members</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-40">Plan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orgs.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <div className="font-medium">{o.name}</div>
                    <div className="text-xs text-muted-foreground">{o.slug}</div>
                  </TableCell>
                  <TableCell className="tabular-nums">{o._count.memberships}</TableCell>
                  <TableCell className="text-muted-foreground">{dateFormat.format(o.createdAt)}</TableCell>
                  <TableCell>
                    <PlanSelect organizationId={o.id} organizationName={o.name} plan={o.plan as PlanId} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
