"use server";

import { hash, verify } from "@node-rs/argon2";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { fieldErrors, handleActionError, type ActionState } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";
import { LIMITS, rateLimit, resetRateLimit } from "@/lib/security/rate-limit";
import { changePasswordSchema, profileSchema } from "@/lib/validation/auth";

/** The signed-in user's own profile. Not tenant data, so it uses the base client. */
export async function updateProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser("/account");
    const parsed = profileSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return fieldErrors(parsed.error);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { name: parsed.data.name } });
      await audit(tx, {
        organizationId: null,
        actorId: user.id,
        action: "user.profile_update",
        entityType: "User",
        entityId: user.id,
        before: { name: user.name },
        after: parsed.data,
      });
    });

    revalidatePath("/", "layout");
    return { ok: true, message: "Your name was saved." };
  } catch (error) {
    return handleActionError(error);
  }
}

/**
 * Changes the password after checking the current one. Like a reset, it signs the
 * account out of every other session; this browser is signed straight back in.
 */
export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser("/account");
    const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return fieldErrors(parsed.error);
    const { currentPassword, newPassword } = parsed.data;
    if (newPassword.toLowerCase().includes(user.email.split("@")[0])) {
      return { error: "Please fix the highlighted field.", fieldErrors: { newPassword: ["Password must not contain your email name"] } };
    }

    const key = `password-change:${user.id}`;
    await rateLimit(key, LIMITS.passwordChangePerUser);
    const record = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
    if (!record?.passwordHash) {
      return { error: "You sign in with Google, so there is no password to change. Use “Forgot password” on the login page to add one." };
    }
    if (!(await verify(record.passwordHash, currentPassword))) {
      return { error: "Please fix the highlighted field.", fieldErrors: { currentPassword: ["Current password is incorrect"] } };
    }

    const passwordHash = await hash(newPassword);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: new Date() } });
      await audit(tx, { organizationId: null, actorId: user.id, action: "user.password_change", entityType: "User", entityId: user.id });
    });
    await resetRateLimit(key);
    await signIn("credentials", { email: user.email, password: newPassword, redirect: false });
  } catch (error) {
    // The password was changed but the new session could not be issued: log in again.
    if (error instanceof AuthError) redirect("/login?callbackUrl=/account");
    return handleActionError(error);
  }
  // Redirect (as signup does) so the page renders with the new session cookie, not the old one.
  redirect(`/account?passwordChanged=${Date.now()}`);
}
