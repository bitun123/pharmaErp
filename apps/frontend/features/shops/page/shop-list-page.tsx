"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertCircle, Loader2, Plus, RefreshCw, SearchX, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";
import { useShops } from "../hooks/useShops";
import {
  buildShopListSearch,
  clampPage,
  hasActiveFilters,
} from "../lib/shop-list-params";
import { useShopListParams } from "../hooks/useShopListParams";
import { ShopFilters } from "../components/shop-filters";
import type { Shop } from "@repo/contracts";
import { ShopEditSheet } from "../components/shop-edit-sheet";
import { ShopDeleteDialog } from "../components/shop-delete-dialog";
import { ShopStatusDialog } from "../components/shop-status-dialog";
import { ShopRegisterSheet } from "../components/shop-register-sheet";
import { ShopRowsSkeleton } from "../components/shop-list-skeleton";
import { ShopPagination } from "../components/shop-pagination";
import { CARD_CLASS, StateMessage } from "../components/shop-parts";
import { ShopTable } from "../components/shop-table";

function describeError(error: unknown): { message: string; signIn: boolean } {
  if (error instanceof ApiError && error.status === 401) {
    return { message: "Your session has expired. Please sign in again.", signIn: true };
  }
  if (error instanceof ApiError && error.status === 403) {
    return { message: "You don't have permission to view shops.", signIn: false };
  }
  return { message: getErrorFriendlyMessage(error), signIn: false };
}

/** Shop Management: the full shop list with server-side search, status filter, sort and paging. */
export function ShopListPage({ canCreate = false, canUpdate = false, canDelete = false }: { canCreate?: boolean; canUpdate?: boolean; canDelete?: boolean }) {
  const pathname = usePathname();
  const [registerOpen, setRegisterOpen] = React.useState(false);
  // `session` changes on every open, which gives the edit form a fresh start (new snapshot of the shop).
  const [editing, setEditing] = React.useState<{ shop: Shop; session: number } | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const openEdit = (shop: Shop) => {
    setEditing((previous) => ({ shop, session: (previous?.session ?? 0) + 1 }));
    setEditOpen(true);
  };
  // Same idea for the Block / Unblock dialog: the shop as it was when the dialog opened.
  const [statusTarget, setStatusTarget] = React.useState<{ shop: Shop; session: number } | null>(null);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const openStatus = (shop: Shop) => {
    setStatusTarget((previous) => ({ shop, session: (previous?.session ?? 0) + 1 }));
    setStatusOpen(true);
  };
  // And for the Delete dialog.
  const [deleteTarget, setDeleteTarget] = React.useState<{ shop: Shop; session: number } | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const openDelete = (shop: Shop) => {
    setDeleteTarget((previous) => ({ shop, session: (previous?.session ?? 0) + 1 }));
    setDeleteOpen(true);
  };
  const { params, setSearch, setStatus, setSort, setPage, reset } = useShopListParams();
  const { data, error, isPending, isError, isFetching, isPlaceholderData, refetch } = useShops(params);

  const filtersOn = hasActiveFilters(params);
  const shops = data?.data ?? [];
  const pagination = data?.pagination;

  // A page past the end (e.g. shops were removed elsewhere, or a hand-edited URL) moves to the last page.
  // `replace` so the Back button does not bounce between the bad and the corrected page.
  React.useEffect(() => {
    if (!pagination || isPlaceholderData) return;
    const fixed = clampPage(params.page, pagination.totalPages);
    if (fixed !== params.page) setPage(fixed, "replace");
  }, [pagination, isPlaceholderData, params.page, setPage]);

  const hrefForPage = (page: number) => `${pathname}${buildShopListSearch({ ...params, page })}`;

  let body: React.ReactNode;
  if (isPending) {
    body = <ShopRowsSkeleton />;
  } else if (isError) {
    const { message, signIn } = describeError(error);
    body = (
      <StateMessage icon={AlertCircle} title="Couldn't load shops" text={message} role="alert">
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
  } else if (shops.length === 0) {
    body = filtersOn ? (
      <StateMessage icon={SearchX} title="No shops match your search" text="Try a different name or code, or clear the filters.">
        <Button type="button" variant="outline" onClick={reset}>Clear filters</Button>
      </StateMessage>
    ) : (
      <StateMessage icon={Store} title="No shops yet" text="Shops you register will appear here." />
    );
  } else {
    body = <ShopTable shops={shops} busy={isPlaceholderData} onEdit={canUpdate ? openEdit : undefined} onChangeStatus={canUpdate ? openStatus : undefined} onDelete={canDelete ? openDelete : undefined} />;
  }

  return (
    <section className={CARD_CLASS} aria-label="Shop Management">
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-base font-semibold sm:text-lg">Shop Management</h1>
          {pagination && (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {pagination.total} {pagination.total === 1 ? "shop" : "shops"}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {isFetching && !isPending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" />}
          {canCreate && (
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              aria-label="Register New Shop"
              className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-3 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-4"
            >
              <Plus className="size-4" />
              <span className="hidden sm:inline">Register New Shop</span>
            </button>
          )}
        </div>
      </div>

      <ShopFilters
        params={params}
        hasFilters={filtersOn}
        onSearch={setSearch}
        onStatus={setStatus}
        onSort={setSort}
        onReset={reset}
      />

      {body}

      {pagination && shops.length > 0 && (
        <ShopPagination pagination={pagination} hrefForPage={hrefForPage} onPageChange={(page) => setPage(page)} />
      )}

      {canCreate && <ShopRegisterSheet open={registerOpen} onOpenChange={setRegisterOpen} />}
      {canUpdate && editing && <ShopEditSheet key={`edit-${editing.session}`} shop={editing.shop} open={editOpen} onOpenChange={setEditOpen} />}
      {canUpdate && statusTarget && (
        <ShopStatusDialog key={`status-${statusTarget.session}`} shop={statusTarget.shop} open={statusOpen} onOpenChange={setStatusOpen} />
      )}
      {canDelete && deleteTarget && (
        <ShopDeleteDialog key={`delete-${deleteTarget.session}`} shop={deleteTarget.shop} open={deleteOpen} onOpenChange={setDeleteOpen} />
      )}

      {/* Announces result changes to screen readers */}
      <p className="sr-only" aria-live="polite">
        {pagination && !isPlaceholderData ? `${pagination.total} shops found` : ""}
      </p>
    </section>
  );
}
