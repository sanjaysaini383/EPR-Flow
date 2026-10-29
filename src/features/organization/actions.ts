"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrors, handleActionError, type ActionState } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { cleanText } from "@/lib/validation/common";
import { organizationDetailsSchema } from "@/lib/validation/organization";

export async function updateOrganizationAction(
  orgSlug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { db, org, user } = await requirePermission(orgSlug, "org.manage");
    const parsed = organizationDetailsSchema.safeParse({
      ...Object.fromEntries(formData),
      entityTypes: formData.getAll("entityTypes"),
      wasteStreams: formData.getAll("wasteStreams"),
    });
    if (!parsed.success) return fieldErrors(parsed.error);

    // Optional fields cleared in the form must be stored as null, not left untouched.
    const d = parsed.data;
    const data = {
      ...d,
      legalName: d.legalName ?? null,
      cpcbRegistrationNo: d.cpcbRegistrationNo ?? null,
      pan: d.pan ?? null,
      cin: d.cin ?? null,
      registeredAddress: d.registeredAddress ?? null,
    };

    await db.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: org.id }, data });
      await audit(tx, {
        organizationId: org.id,
        actorId: user.id,
        action: "organization.update",
        entityType: "Organization",
        entityId: org.id,
        before: org,
        after: data,
      });
    });

    revalidatePath(`/o/${orgSlug}`, "layout");
    return { ok: true, message: "Organization details saved." };
  } catch (error) {
    return handleActionError(error);
  }
}

/** Any member may leave. The last admin must make someone else admin, or delete the organization. */
export async function leaveOrganizationAction(orgSlug: string): Promise<ActionState> {
  try {
    const { db, org, user, role } = await getOrgContext(orgSlug);
    const refused = await db.$transaction(async (tx): Promise<ActionState | null> => {
      if (role === "ADMIN" && (await tx.membership.count({ where: { role: "ADMIN" } })) <= 1) {
        return { error: "You are the only admin. Make another member an admin first, or delete the organization." };
      }
      const membership = await tx.membership.findFirst({ where: { userId: user.id } });
      if (!membership) return { error: "You are no longer a member of this organization." };
      await tx.membership.delete({ where: { id: membership.id } });
      await audit(tx, {
        organizationId: org.id,
        actorId: user.id,
        action: "member.leave",
        entityType: "Membership",
        entityId: membership.id,
        before: { userId: user.id, role },
      });
      return null;
    });
    if (refused) return refused;
  } catch (error) {
    return handleActionError(error);
  }
  redirect("/o");
}

/**
 * Admin-only. The organization is soft-deleted: it disappears for every member (and from
 * cron jobs, reminders and invitations), but its records stay so the EPRFlow team can
 * restore it, and its certificate numbers still count in cross-organisation duplicate checks.
 */
export async function deleteOrganizationAction(orgSlug: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { db, org, user } = await requirePermission(orgSlug, "org.manage");
    if (cleanText(String(formData.get("confirmName") ?? "")) !== org.name) {
      return { error: "Please fix the highlighted field.", fieldErrors: { confirmName: [`Type “${org.name}” exactly to confirm`] } };
    }
    await db.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: org.id }, data: { deletedAt: new Date() } });
      await audit(tx, {
        organizationId: org.id,
        actorId: user.id,
        action: "organization.delete",
        entityType: "Organization",
        entityId: org.id,
        before: { name: org.name, slug: org.slug },
      });
    });
  } catch (error) {
    return handleActionError(error);
  }
  redirect("/o");
}
