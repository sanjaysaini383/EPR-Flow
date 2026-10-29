import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { planName } from "@/lib/pricing";
import { getOrgContext } from "@/lib/auth/session";
import { updateOrganizationAction } from "@/features/organization/actions";
import { DeleteOrganizationDialog, LeaveOrganizationButton } from "./danger-zone";
import { OrganizationSettingsForm } from "./organization-form";

export const metadata: Metadata = { title: "Organization settings" };

export default async function OrganizationSettingsPage({ params }: PageProps<"/o/[orgSlug]/settings">) {
  const { orgSlug } = await params;
  const { org, role, db, can } = await getOrgContext(orgSlug);
  const [memberCount, adminCount] = await Promise.all([db.membership.count(), db.membership.count({ where: { role: "ADMIN" } })]);

  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeader title="Organization" description="Company details used across reports and CPCB exports." />
      <Card className="gap-0 py-4">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-2">
            Plan <Badge variant="secondary">{planName(org.plan)}</Badge>
          </span>
          <Link href={`/o/${orgSlug}/settings/plan`} className="text-primary underline-offset-4 hover:underline">
            Plan & usage
          </Link>
        </CardContent>
      </Card>
      <OrganizationSettingsForm
        action={updateOrganizationAction.bind(null, orgSlug)}
        canEdit={can("org.manage")}
        defaults={{
          name: org.name,
          legalName: org.legalName,
          entityTypes: org.entityTypes,
          wasteStreams: org.wasteStreams,
          headOfficeState: org.headOfficeState,
          cpcbRegistrationNo: org.cpcbRegistrationNo,
          pan: org.pan,
          cin: org.cin,
          registeredAddress: org.registeredAddress,
        }}
      />
      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle>Leave or delete</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid gap-0.5">
              <span className="font-medium">Leave this organization</span>
              <span className="text-muted-foreground">
                {role === "ADMIN" && adminCount <= 1 ? "You are the only admin: make another member an admin first." : "You lose access; an admin can invite you again."}
              </span>
            </div>
            <LeaveOrganizationButton orgSlug={orgSlug} orgName={org.name} />
          </div>
          {can("org.manage") && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <div className="grid gap-0.5">
                <span className="font-medium">Delete this organization</span>
                <span className="text-muted-foreground">Removes it for all {memberCount} member(s). Asks you to type its name.</span>
              </div>
              <DeleteOrganizationDialog orgSlug={orgSlug} orgName={org.name} memberCount={memberCount} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
