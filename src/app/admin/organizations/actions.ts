"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { handleActionError, type ActionState } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";
import { PLAN_IDS } from "@/lib/domain/plans";
import { planName } from "@/lib/pricing";

const ID = /^[a-z0-9]{10,40}$/i;
const planSchema = z.enum(PLAN_IDS, { message: "Choose a plan" });

/** Billing is not connected, so the EPRFlow team sets each organisation's plan here. */
export async function setOrganizationPlanAction(organizationId: string, plan: string): Promise<ActionState> {
  try {
    const admin = await requirePlatformAdmin();
    const parsed = planSchema.safeParse(plan);
    if (!ID.test(organizationId) || !parsed.success) return { error: "Choose a plan." };

    return await prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUnique({ where: { id: organizationId }, select: { plan: true, deletedAt: true } });
      if (!org || org.deletedAt) return { error: "Organization not found." };
      if (org.plan === parsed.data) return { ok: true };
      await tx.organization.update({ where: { id: organizationId }, data: { plan: parsed.data } });
      // Logged in the organisation's own audit trail so its admins can see the change.
      await audit(tx, {
        organizationId,
        actorId: admin.id,
        action: "organization.plan_change",
        entityType: "Organization",
        entityId: organizationId,
        before: { plan: org.plan },
        after: { plan: parsed.data },
      });
      revalidatePath("/admin/organizations");
      return { ok: true, message: `Plan changed to ${planName(parsed.data)}.` };
    });
  } catch (error) {
    return handleActionError(error);
  }
}
