"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FormError, FormField } from "@/components/app/form-field";
import { PasswordInput, PasswordRules } from "@/components/app/password-input";
import { SubmitButton } from "@/components/app/submit-button";
import { Input } from "@/components/ui/input";
import { changePasswordAction, updateProfileAction } from "@/features/account/actions";
import { useFormAction } from "@/hooks/use-form-action";
import type { ActionState } from "@/lib/actions";

export function ProfileForm({ name }: { name: string }) {
  const [state, onSubmit, pending] = useFormAction(updateProfileAction, {} as ActionState);

  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message);
  }, [state]);

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormError message={state.fieldErrors ? undefined : state.error} />
      <FormField label="Full name" htmlFor="name" error={state.fieldErrors?.name}>
        <Input id="name" name="name" defaultValue={name} autoComplete="name" required />
      </FormField>
      <div className="flex justify-end">
        <SubmitButton pending={pending}>Save name</SubmitButton>
      </div>
    </form>
  );
}

/** On success the action redirects back to the account page, which shows the confirmation. */
export function ChangePasswordForm() {
  const [state, onSubmit, pending] = useFormAction(changePasswordAction, {} as ActionState);
  const [password, setPassword] = useState("");

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormError message={state.fieldErrors ? undefined : state.error} />
      <FormField label="Current password" htmlFor="currentPassword" error={state.fieldErrors?.currentPassword}>
        <PasswordInput id="currentPassword" name="currentPassword" autoComplete="current-password" required />
      </FormField>
      <div className="grid gap-2">
        <FormField label="New password" htmlFor="newPassword" error={state.fieldErrors?.newPassword}>
          <PasswordInput id="newPassword" name="newPassword" autoComplete="new-password" required onValueChange={setPassword} />
        </FormField>
        <PasswordRules value={password} />
      </div>
      <div className="flex justify-end">
        <SubmitButton pending={pending}>Change password</SubmitButton>
      </div>
    </form>
  );
}
