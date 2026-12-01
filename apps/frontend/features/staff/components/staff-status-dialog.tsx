"use client";

import * as React from "react";
import type { Staff } from "@repo/contracts";
import { toast } from "@/components/ui/toast";
import { useSetStaffStatus } from "../hooks/useStaff";
import { changeStaffStatus, statusActionFor } from "../lib/staff-status";
import { StaffReasonDialog } from "./staff-reason-dialog";

type Props = {
  /** The staff member as the screen last knew them. Their state decides whether this blocks or unblocks. */
  staff: Staff;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * Blocks or unblocks a staff member. A reason is required to block and optional to unblock.
 * The action is fixed when it opens (mount a fresh one with a new `key`), so a background refresh cannot flip
 * a half-typed "Block" into an "Unblock".
 */
export function StaffStatusDialog({ staff, open, onOpenChange }: Props) {
  const [action] = React.useState(() => statusActionFor(staff));
  const mutation = useSetStaffStatus(staff.id);
  const blocking = !action.nextIsActive;

  return (
    <StaffReasonDialog
      open={open}
      onOpenChange={onOpenChange}
      title={action.title}
      description={
        blocking
          ? `Blocking ${staff.name} signs them out right away. They cannot sign in again until you unblock them.`
          : `Unblocking ${staff.name} lets them sign in again.`
      }
      reasonRequired={action.reasonRequired}
      placeholder={blocking ? "Why is this person being blocked?" : "Why is this person being unblocked?"}
      confirmLabel={action.verb}
      pendingLabel={blocking ? "Blocking..." : "Unblocking..."}
      destructive={blocking}
      onConfirm={async (reason) => {
        const result = await changeStaffStatus(action.nextIsActive, reason, mutation.mutateAsync);
        if (!result.ok) return result;
        toast.add({
          type: "success",
          title: action.nextIsActive ? "Staff member unblocked" : "Staff member blocked",
          description: action.nextIsActive ? `${staff.name} can sign in again.` : `${staff.name} was blocked and signed out.`,
        });
        return { ok: true };
      }}
    />
  );
}
