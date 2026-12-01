"use client";

import { Ban, CheckCircle2, MoreVertical, Pencil, Trash2 } from "lucide-react";
import type { Staff } from "@repo/contracts";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Props = {
  staff: Staff;
  /** Each action is shown only when its handler is given (the admin may hold only some permissions). */
  onEdit?: (staff: Staff) => void;
  onChangeStatus?: (staff: Staff) => void;
  onRemove?: (staff: Staff) => void;
};

/** The three-dot button of a staff row. */
export function StaffActionsMenu({ staff, onEdit, onChangeStatus, onRemove }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Actions for ${staff.name}`}
        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-popup-open:bg-accent data-popup-open:text-foreground"
      >
        <MoreVertical className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {onEdit && (
          <DropdownMenuItem onClick={() => onEdit(staff)}>
            <Pencil className="size-4" />
            Edit
          </DropdownMenuItem>
        )}
        {onChangeStatus && (
          <DropdownMenuItem onClick={() => onChangeStatus(staff)} className={staff.isActive ? "text-destructive focus:text-destructive" : undefined}>
            {staff.isActive ? <Ban className="size-4" /> : <CheckCircle2 className="size-4" />}
            {staff.isActive ? "Block" : "Unblock"}
          </DropdownMenuItem>
        )}
        {onRemove && (
          <DropdownMenuItem onClick={() => onRemove(staff)} className="text-destructive focus:text-destructive">
            <Trash2 className="size-4" />
            Remove
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
