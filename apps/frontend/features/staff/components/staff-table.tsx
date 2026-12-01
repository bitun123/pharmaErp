"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";
import type { Staff } from "@repo/contracts";
import { StatusBadge, formatShopDate } from "@/features/shops/components/shop-parts";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { shouldOpenRowOnClick } from "@/lib/row-click";
import { StaffActionsMenu } from "./staff-actions-menu";
import { StaffAvatar } from "./staff-parts";

const EMPTY = "—";

function StaffName({ staff }: { staff: Staff }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <StaffAvatar name={staff.name} />
      <div className="min-w-0">
        <Link
          href={`/admin/staff/${staff.id}`}
          title={staff.name}
          className="block truncate text-[13px] font-semibold hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {staff.name}
        </Link>
        <p className="truncate text-[11px] text-muted-foreground" title={staff.email}>
          {staff.email}
        </p>
      </div>
    </div>
  );
}

const statusOf = (staff: Staff) => (staff.isActive ? "active" : "blocked");

type Handlers = {
  onEdit?: (staff: Staff) => void;
  onChangeStatus?: (staff: Staff) => void;
  onRemove?: (staff: Staff) => void;
};

const hasActions = (handlers: Handlers) => Boolean(handlers.onEdit || handlers.onChangeStatus || handlers.onRemove);

/** One page of staff: a table from `md` up, cards on phones. `busy` dims it while the next page loads. */
export function StaffTable({ staff, busy, ...handlers }: { staff: Staff[]; busy: boolean } & Handlers) {
  const router = useRouter();

  // The whole row or card opens the staff member. Links and buttons inside keep their own behavior.
  const openStaff = (event: React.MouseEvent, id: string) => {
    if (shouldOpenRowOnClick(event, window.getSelection()?.toString())) router.push(`/admin/staff/${id}`);
  };

  return (
    <div aria-busy={busy} className={busy ? "opacity-60 transition-opacity" : "transition-opacity"}>
      {/* Tablet / desktop: table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-3xl text-left text-[13px]">
          <thead className="border-y border-border/60 text-[13px] font-medium text-muted-foreground dark:bg-muted/60 dark:text-[11px] dark:tracking-wider dark:uppercase">
            <tr>
              <th className="px-6 py-3.5 font-medium dark:font-semibold">Name</th>
              <th className="hidden px-4 py-3.5 font-medium dark:font-semibold lg:table-cell">Phone</th>
              <th className="hidden px-4 py-3.5 font-medium dark:font-semibold lg:table-cell">Title</th>
              <th className="hidden px-4 py-3.5 font-medium dark:font-semibold xl:table-cell">Added</th>
              <th className="px-4 py-3.5 font-medium dark:font-semibold">Status</th>
              <th className="px-6 py-3.5 text-right font-medium dark:font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-transparent dark:divide-border">
            {staff.map((member) => (
              <tr key={member.id} onClick={(event) => openStaff(event, member.id)} className="cursor-pointer transition-colors hover:bg-muted/50">
                <td className="max-w-72 px-6 py-3.5"><StaffName staff={member} /></td>
                <td className="hidden px-4 py-3.5 font-mono text-[11px] lg:table-cell">{member.phoneNumber || EMPTY}</td>
                <td className="hidden max-w-40 truncate px-4 py-3.5 lg:table-cell" title={member.title ?? undefined}>{member.title || EMPTY}</td>
                <td className="hidden px-4 py-3.5 font-mono text-[11px] xl:table-cell">{formatShopDate(member.createdAt)}</td>
                <td className="px-4 py-3.5"><StatusBadge status={statusOf(member)} /></td>
                <td className="px-6 py-3.5 text-right">
                  {hasActions(handlers) ? (
                    <StaffActionsMenu staff={member} {...handlers} />
                  ) : (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Link
                            href={`/admin/staff/${member.id}`}
                            aria-label={`View ${member.name}`}
                            className="inline-flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          />
                        }
                      >
                        <Eye className="size-4" />
                      </TooltipTrigger>
                      <TooltipContent>View details</TooltipContent>
                    </Tooltip>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: cards */}
      <ul className="divide-y divide-border border-t border-border md:hidden">
        {staff.map((member) => (
          <li key={member.id} onClick={(event) => openStaff(event, member.id)} className="cursor-pointer space-y-3 p-4 transition-colors active:bg-muted/50">
            <div className="flex items-start justify-between gap-3">
              <StaffName staff={member} />
              <div className="flex shrink-0 items-center gap-2">
                <StatusBadge status={statusOf(member)} />
                {hasActions(handlers) && <StaffActionsMenu staff={member} {...handlers} />}
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Phone</dt>
                <dd className="mt-0.5 font-mono text-[11px]">{member.phoneNumber || EMPTY}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Title</dt>
                <dd className="mt-0.5 truncate">{member.title || EMPTY}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
