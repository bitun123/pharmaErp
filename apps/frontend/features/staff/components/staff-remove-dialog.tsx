"use client";

import type { Staff } from "@repo/contracts";
import { toast } from "@/components/ui/toast";
import { useRemoveStaff } from "../hooks/useStaff";
import { removeStaffMember } from "../lib/staff-status";
import { StaffReasonDialog } from "./staff-reason-dialog";

type Props = {
  staff: Staff;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after the staff member was removed and the dialog closed (the details page uses it to leave the page). */
  onRemoved?: () => void;
};

/**
 * Asks for a reason (always required), then removes a staff member. They are signed out right away and can no
 * longer sign in. Mount a fresh one each time it opens (give it a new `key`).
 */
export function StaffRemoveDialog({ staff, open, onOpenChange, onRemoved }: Props) {
  const mutation = useRemoveStaff(staff.id);

  return (
    <StaffReasonDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Remove staff member"
      description={`Removing ${staff.name} signs them out right away, and they cannot sign in again. They disappear from your staff list.`}
      reasonRequired
      placeholder="Why is this person being removed?"
      confirmLabel="Remove"
      pendingLabel="Removing..."
      destructive
      onDone={onRemoved}
      onConfirm={async (reason) => {
        const result = await removeStaffMember(reason, mutation.mutateAsync);
        if (!result.ok) return result;
        toast.add({ type: "success", title: "Staff member removed", description: `${staff.name} was removed and signed out.` });
        return { ok: true };
      }}
    />
  );
}
