"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertCircle, Loader2, Plus, RefreshCw, SearchX, Users } from "lucide-react";
import type { Staff } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { CARD_CLASS, StateMessage } from "@/features/shops/components/shop-parts";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";
import { StaffFilters } from "../components/staff-filters";
import { StaffEditSheet } from "../components/staff-edit-sheet";
import { StaffPagination } from "../components/staff-pagination";
import { StaffRegisterSheet } from "../components/staff-register-sheet";
import { StaffRemoveDialog } from "../components/staff-remove-dialog";
import { StaffRowsSkeleton } from "../components/staff-skeletons";
import { StaffStatusDialog } from "../components/staff-status-dialog";
import { StaffTable } from "../components/staff-table";
import { useStaffList } from "../hooks/useStaff";
import { useStaffListParams } from "../hooks/useStaffListParams";
import { buildStaffListSearch, clampPage, hasActiveFilters } from "../lib/staff-list-params";

function describeError(error: unknown): { message: string; signIn: boolean } {
  if (error instanceof ApiError && error.status === 401) {
    return { message: "Your session has expired. Please sign in again.", signIn: true };
  }
  if (error instanceof ApiError && error.status === 403) {
    return { message: "You don't have permission to view staff.", signIn: false };
  }
  return { message: getErrorFriendlyMessage(error), signIn: false };
}

type Target = { staff: Staff; session: number };

/** Staff: the shop's staff list with server-side search, status filter, sort and paging. */
export function StaffListPage({
  canCreate = false,
  canUpdate = false,
  canDelete = false,
}: {
  canCreate?: boolean;
  canUpdate?: boolean;
  canDelete?: boolean;
}) {
  const pathname = usePathname();
  const [registerOpen, setRegisterOpen] = React.useState(false);
  // `session` changes on every open, which gives each sheet or dialog a fresh start (new snapshot of the member).
  const [editing, setEditing] = React.useState<Target | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const [statusTarget, setStatusTarget] = React.useState<Target | null>(null);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const [removeTarget, setRemoveTarget] = React.useState<Target | null>(null);
  const [removeOpen, setRemoveOpen] = React.useState(false);

  const openEdit = (staff: Staff) => {
    setEditing((previous) => ({ staff, session: (previous?.session ?? 0) + 1 }));
    setEditOpen(true);
  };
  const openStatus = (staff: Staff) => {
    setStatusTarget((previous) => ({ staff, session: (previous?.session ?? 0) + 1 }));
    setStatusOpen(true);
  };
  const openRemove = (staff: Staff) => {
    setRemoveTarget((previous) => ({ staff, session: (previous?.session ?? 0) + 1 }));
    setRemoveOpen(true);
  };

  const { params, setSearch, setStatus, setSort, setPage, reset } = useStaffListParams();
  const { data, error, isPending, isError, isFetching, isPlaceholderData, refetch } = useStaffList(params);

  const filtersOn = hasActiveFilters(params);
  const staff = data?.data ?? [];
  const pagination = data?.pagination;

  // A page past the end (e.g. people were removed elsewhere, or a hand-edited URL) moves to the last page.
  // `replace` so the Back button does not bounce between the bad and the corrected page.
  React.useEffect(() => {
    if (!pagination || isPlaceholderData) return;
    const fixed = clampPage(params.page, pagination.totalPages);
    if (fixed !== params.page) setPage(fixed, "replace");
  }, [pagination, isPlaceholderData, params.page, setPage]);

  const hrefForPage = (page: number) => `${pathname}${buildStaffListSearch({ ...params, page })}`;

  let body: React.ReactNode;
  if (isPending) {
    body = <StaffRowsSkeleton />;
  } else if (isError) {
    const { message, signIn } = describeError(error);
    body = (
      <StateMessage icon={AlertCircle} title="Couldn't load staff" text={message} role="alert">
        {signIn ? (
          <Link href="/signin" className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            Sign in
          </Link>
        ) : (
          <Button type="button" variant="outline" onClick={() => refetch()} disabled={isFetching} className="gap-2">
            <RefreshCw className={isFetching ? "size-4 animate-spin" : "size-4"} />
            Try again
          </Button>
        )}
      </StateMessage>
    );
  } else if (staff.length === 0) {
    body = filtersOn ? (
      <StateMessage icon={SearchX} title="No staff match your search" text="Try a different name or email, or clear the filters.">
        <Button type="button" variant="outline" onClick={reset}>Clear filters</Button>
      </StateMessage>
    ) : (
      <StateMessage icon={Users} title="No staff yet" text={canCreate ? "Add your first staff member to get started." : "Staff members added to your shop will appear here."} />
    );
  } else {
    body = (
      <StaffTable
        staff={staff}
        busy={isPlaceholderData}
        onEdit={canUpdate ? openEdit : undefined}
        onChangeStatus={canUpdate ? openStatus : undefined}
        onRemove={canDelete ? openRemove : undefined}
      />
    );
  }

  return (
    <section className={CARD_CLASS} aria-label="Staff">
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-base font-semibold sm:text-lg">Staff</h1>
          {pagination && (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {pagination.total} {pagination.total === 1 ? "member" : "members"}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {isFetching && !isPending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" />}
          {canCreate && (
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              aria-label="Add Staff Member"
              className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-3 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-4"
            >
              <Plus className="size-4" />
              <span className="hidden sm:inline">Add Staff Member</span>
            </button>
          )}
        </div>
      </div>

      <StaffFilters params={params} hasFilters={filtersOn} onSearch={setSearch} onStatus={setStatus} onSort={setSort} onReset={reset} />

      {body}

      {pagination && staff.length > 0 && (
        <StaffPagination pagination={pagination} hrefForPage={hrefForPage} onPageChange={(page) => setPage(page)} />
      )}

      {canCreate && <StaffRegisterSheet open={registerOpen} onOpenChange={setRegisterOpen} />}
      {canUpdate && editing && <StaffEditSheet key={`edit-${editing.session}`} staff={editing.staff} open={editOpen} onOpenChange={setEditOpen} />}
      {canUpdate && statusTarget && (
        <StaffStatusDialog key={`status-${statusTarget.session}`} staff={statusTarget.staff} open={statusOpen} onOpenChange={setStatusOpen} />
      )}
      {canDelete && removeTarget && (
        <StaffRemoveDialog key={`remove-${removeTarget.session}`} staff={removeTarget.staff} open={removeOpen} onOpenChange={setRemoveOpen} />
      )}

      {/* Announces result changes to screen readers */}
      <p className="sr-only" aria-live="polite">
        {pagination && !isPlaceholderData ? `${pagination.total} staff found` : ""}
      </p>
    </section>
  );
}
