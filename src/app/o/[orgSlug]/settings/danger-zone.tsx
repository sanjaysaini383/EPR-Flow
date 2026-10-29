"use client";

import { DoorOpenIcon, Trash2Icon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError, FormField } from "@/components/app/form-field";
import { SubmitButton } from "@/components/app/submit-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deleteOrganizationAction, leaveOrganizationAction } from "@/features/organization/actions";
import { useFormAction } from "@/hooks/use-form-action";
import type { ActionState } from "@/lib/actions";

export function LeaveOrganizationButton({ orgSlug, orgName }: { orgSlug: string; orgName: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <DoorOpenIcon /> Leave
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Leave {orgName}?</DialogTitle>
          <DialogDescription>You will lose access straight away. An admin can invite you again later.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost" disabled={pending}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                // On success the action redirects; it only returns when leaving is refused.
                const result = await leaveOrganizationAction(orgSlug);
                if (result.error) toast.error(result.error);
              })
            }
          >
            Leave organization
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteOrganizationDialog({ orgSlug, orgName, memberCount }: { orgSlug: string; orgName: string; memberCount: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive">
          <Trash2Icon /> Delete
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        {/* Remount on open so a previous attempt's text and errors are cleared. */}
        {open && <DeleteOrganizationForm orgSlug={orgSlug} orgName={orgName} memberCount={memberCount} />}
      </DialogContent>
    </Dialog>
  );
}

function DeleteOrganizationForm({ orgSlug, orgName, memberCount }: { orgSlug: string; orgName: string; memberCount: number }) {
  const [state, onSubmit, pending] = useFormAction(deleteOrganizationAction.bind(null, orgSlug), {} as ActionState);
  const [typed, setTyped] = useState("");
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <DialogHeader>
        <DialogTitle>Delete {orgName}?</DialogTitle>
        <DialogDescription>
          {memberCount === 1 ? "You will lose access" : `All ${memberCount} members will lose access`}, reminders stop and pending invitations
          stop working. Records are kept, not erased, so the EPRFlow team can restore the company if this was a mistake.
        </DialogDescription>
      </DialogHeader>
      <FormError message={state.fieldErrors ? undefined : state.error} />
      <FormField label={`Type “${orgName}” to confirm`} htmlFor="confirmName" error={state.fieldErrors?.confirmName}>
        <Input id="confirmName" name="confirmName" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </FormField>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="ghost" disabled={pending}>
            Cancel
          </Button>
        </DialogClose>
        <SubmitButton variant="destructive" pending={pending} disabled={typed.trim() !== orgName}>
          Delete organization
        </SubmitButton>
      </DialogFooter>
    </form>
  );
}
