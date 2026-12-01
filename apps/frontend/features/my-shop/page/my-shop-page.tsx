"use client";

import * as React from "react";
import { AlertCircle, Ban, Loader2, Mail, Pencil, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminCell, CARD_CLASS, StatusBadge, formatShopDateTime } from "@/features/shops/components/shop-parts";
import { describeShopLoadError } from "@/features/shops/lib/shop-detail";
import { cn } from "@/lib/utils";
import { useMyShop } from "../hooks/useMyShop";
import { InfoField, MyShopLogo, MyShopProblem, MyShopSkeleton } from "../components/my-shop-parts";
import { MyShopEditSheet } from "../components/my-shop-edit-sheet";

const EMPTY = "—";

/** The shop admin's own shop in full: its details, and the Edit button when they are allowed to change it. */
export function MyShopPage({ canUpdate = false }: { canUpdate?: boolean }) {
  // `editSession` changes on every open, which gives the edit form a fresh start (new snapshot of the shop).
  const [editSession, setEditSession] = React.useState(0);
  const [editOpen, setEditOpen] = React.useState(false);
  const { data, error, isError, isPending, isFetching, refetch } = useMyShop();
  const shop = data?.data;
  const problem = isError ? describeShopLoadError(error) : null;

  if (problem && (!shop || problem.kind === "not-found" || problem.kind === "forbidden" || problem.kind === "unauthorized")) {
    return <MyShopProblem problem={problem} onRetry={() => refetch()} retrying={isFetching} />;
  }
  if (!shop) return isPending || isFetching ? <MyShopSkeleton /> : <MyShopProblem problem={describeShopLoadError(null)} onRetry={() => refetch()} retrying={false} />;

  const admin = shop.admin;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <MyShopLogo key={shop.logo ?? "no-logo"} shop={shop} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight break-words sm:text-2xl">{shop.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={shop.isActive ? "active" : "blocked"} />
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">{shop.shopCode}</code>
          </div>
        </div>
        {isFetching && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" />}
        {canUpdate && (
          <Button
            type="button"
            variant="outline"
            className="h-9 gap-2"
            disabled={!shop.isActive}
            title={shop.isActive ? undefined : "A blocked shop cannot be edited"}
            onClick={() => {
              setEditSession((n) => n + 1);
              setEditOpen(true);
            }}
          >
            <Pencil className="size-4" />
            Edit
          </Button>
        )}
      </div>

      {problem && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <p className="flex-1">Couldn&apos;t refresh. You are seeing the last details that loaded.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            Try again
          </Button>
        </div>
      )}

      {!shop.isActive && (
        <div role="status" className="flex items-start gap-2 rounded-lg bg-error-container p-3 text-sm text-on-error-container">
          <Ban className="mt-0.5 size-4 shrink-0" />
          <p>This shop is blocked. Please contact your Super Administrator.</p>
        </div>
      )}

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        <section className={cn(CARD_CLASS, "p-4 sm:p-6 lg:col-span-2")} aria-label="Shop information">
          <h2 className="text-base font-semibold">Shop information</h2>
          <dl className="mt-2 divide-y divide-border/60">
            <InfoField label="Shop name">{shop.name}</InfoField>
            <InfoField label="Shop code">
              <code className="font-mono text-xs">{shop.shopCode}</code>
            </InfoField>
            <InfoField label="Slug">
              <code className="font-mono text-xs">{shop.slug}</code>
            </InfoField>
            <InfoField label="Address">{shop.address || <span className="font-normal text-muted-foreground">No address added</span>}</InfoField>
            <InfoField label="Status">
              <StatusBadge status={shop.isActive ? "active" : "blocked"} />
            </InfoField>
            <InfoField label="Created">{formatShopDateTime(shop.createdAt)}</InfoField>
            <InfoField label="Last updated">{formatShopDateTime(shop.updatedAt)}</InfoField>
          </dl>
        </section>

        <section className={cn(CARD_CLASS, "p-4 sm:p-6")} aria-label="Shop administrator">
          <h2 className="text-base font-semibold">Shop administrator</h2>
          {admin?.name?.trim() ? (
            <div className="mt-4 space-y-4">
              <AdminCell name={admin.name.trim()} />
              <dl className="space-y-3 text-sm">
                <div className="flex items-start gap-2">
                  <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <dd className="min-w-0 break-all">{admin.email || EMPTY}</dd>
                </div>
                <div className="flex items-start gap-2">
                  <Phone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <dd className="min-w-0 break-words">{admin.phoneNumber || EMPTY}</dd>
                </div>
              </dl>
              <p className="text-xs text-muted-foreground">To change these details, contact your Super Administrator.</p>
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">No administrator is assigned to this shop.</p>
          )}
        </section>
      </div>

      {canUpdate && editSession > 0 && <MyShopEditSheet key={editSession} shop={shop} open={editOpen} onOpenChange={setEditOpen} />}
    </div>
  );
}
