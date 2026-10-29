import { ArrowRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FormSuccess } from "@/components/app/form-field";
import { Logo } from "@/components/app/logo";
import { PageHeader } from "@/components/app/page-header";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadSignInMethods } from "@/features/account/queries";
import { listUserOrganizations, requireUser } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/domain/permissions";
import { ChangePasswordForm, ProfileForm } from "./account-forms";

export const metadata: Metadata = { title: "Account" };

const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const user = await requireUser("/account");
  // Set by changePasswordAction's redirect; a new value each time remounts (empties) the form.
  const { passwordChanged } = await searchParams;
  const changedAt = typeof passwordChanged === "string" ? passwordChanged : undefined;
  const [methods, orgs] = await Promise.all([loadSignInMethods(user.id), listUserOrganizations(user.id)]);
  const googleLinked = methods.providers.includes("google");

  return (
    <div className="min-h-svh">
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b bg-background/80 px-4 backdrop-blur sm:px-6">
        <Link href="/o" aria-label="Back to EPRFlow">
          <Logo />
        </Link>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span className="hidden sm:inline">{user.email}</span>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto grid max-w-3xl gap-6 p-4 sm:p-6">
        <PageHeader title="Account" description={`Signed in as ${user.email} · member since ${dateFormat.format(methods.memberSince)}`} />

        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>Your name appears to your team, in the audit log and on reminder emails.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm name={user.name ?? ""} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Password</CardTitle>
            <CardDescription>
              {methods.hasPassword
                ? `Changing it signs you out on every other device.${methods.passwordChangedAt ? ` Last changed ${dateFormat.format(methods.passwordChangedAt)}.` : ""}`
                : "You sign in with Google, so there is no password to change."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {changedAt && <FormSuccess message="Password changed. You have been signed out on every other device." />}
            {methods.hasPassword ? (
              <ChangePasswordForm key={changedAt} />
            ) : (
              <p className="text-sm text-muted-foreground">
                To also sign in with a password, log out and use{" "}
                <Link href="/forgot-password" className="font-medium text-foreground underline-offset-4 hover:underline">
                  Forgot password
                </Link>{" "}
                — we&apos;ll email a link to set one.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sign-in methods</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <div className="flex items-center justify-between">
              <span>Email and password</span>
              {methods.hasPassword ? <Badge variant="secondary">On</Badge> : <Badge variant="outline">Not set</Badge>}
            </div>
            <div className="flex items-center justify-between">
              <span>Google</span>
              {googleLinked ? <Badge variant="secondary">Linked</Badge> : <Badge variant="outline">Not linked</Badge>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Organizations ({orgs.length})</CardTitle>
            <CardDescription>Companies you can access. To leave one, open its Organization settings.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-1">
            {orgs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                You are not part of a company yet.{" "}
                <Link href="/onboarding" className="font-medium text-foreground underline-offset-4 hover:underline">
                  Create one
                </Link>
              </p>
            ) : (
              orgs.map((o) => (
                <Link key={o.id} href={`/o/${o.slug}/dashboard`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted">
                  <span className="truncate font-medium">{o.name}</span>
                  <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                    {ROLE_LABELS[o.role]}
                    <ArrowRightIcon className="size-4" />
                  </span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
