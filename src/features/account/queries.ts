import "server-only";
import { prisma } from "@/lib/db/client";

/** How the user can sign in: a password, linked providers (e.g. Google), and since when. */
export async function loadSignInMethods(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { passwordHash: true, passwordChangedAt: true, createdAt: true, accounts: { select: { provider: true } } },
  });
  return {
    hasPassword: Boolean(user.passwordHash),
    passwordChangedAt: user.passwordChangedAt,
    memberSince: user.createdAt,
    providers: [...new Set(user.accounts.map((a) => a.provider))],
  };
}
