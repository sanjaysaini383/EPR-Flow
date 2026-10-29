"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PLAN_IDS, type PlanId } from "@/lib/domain/plans";
import { planName } from "@/lib/pricing";
import { setOrganizationPlanAction } from "./actions";

export function PlanSelect({ organizationId, organizationName, plan }: { organizationId: string; organizationName: string; plan: PlanId }) {
  const [pending, startTransition] = useTransition();
  return (
    <Select
      value={plan}
      disabled={pending}
      onValueChange={(value) =>
        startTransition(async () => {
          const result = await setOrganizationPlanAction(organizationId, value);
          if (result.error) toast.error(result.error);
          else if (result.message) toast.success(result.message);
        })
      }
    >
      <SelectTrigger size="sm" className="w-36" aria-label={`Plan for ${organizationName}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PLAN_IDS.map((id) => (
          <SelectItem key={id} value={id}>
            {planName(id)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
