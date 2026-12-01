"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Ban, CheckCircle2, Loader2, Mail, Pencil, Phone, RefreshCw, SearchX, ShieldAlert, Store, Trash2, WifiOff } from "lucide-react";
import type { Shop } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useShop } from "../hooks/useShops";
import { SHOP_NOT_FOUND, describeShopLoadError, isValidShopIdentifier, type ShopLoadProblem } from "../lib/shop-detail";
import { ShopDetailSkeleton } from "../components/shop-detail-skeleton";
import { ShopEditSheet } from "../components/shop-edit-sheet";
import { ShopDeleteDialog } from "../components/shop-delete-dialog";
import { ShopStatusDialog } from "../components/shop-status-dialog";
import { AdminCell, CARD_CLASS, StateMessage, StatusBadge, formatShopDateTime } from "../components/shop-parts";

const EMPTY = "—";

const PROBLEM_ICONS: Record<ShopLoadProblem["kind"], typeof Store> = {
  "not-found": SearchX,
  unauthorized: ShieldAlert,
  forbidden: ShieldAlert,
  network: WifiOff,
  server: AlertCircle,
};

/** The shop's logo, or an icon when there is none or the image cannot be loaded. */
function ShopLogo({ shop }: { shop: Shop }) {
  const [failed, setFailed] = React.useState(false);
  const Icon = shop.isActive ? Store : Ban;

  if (shop.logo && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote ImageKit URL; no next/image config needed
      <img
        src={shop.logo}
        alt={`${shop.name} logo`}
        onError={() => setFailed(true)}
        className="size-16 shrink-0 rounded-xl border border-border bg-muted object-contain"
      />
    );
  }
  return (
    <div
      className={cn(
        "flex size-16 shrink-0 items-center justify-center rounded-xl",
        shop.isActive ? "bg-muted text-primary" : "bg-error-container text-on-error-container",
      )}
    >
      <Icon className="size-7" />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm font-medium break-words">{children}</dd>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href="/shops"
      className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <ArrowLeft className="size-4" />
      Shop Management
    </Link>
  );
}

function ProblemView({ problem, onRetry, retrying }: { problem: ShopLoadProblem; onRetry: () => void; retrying: boolean }) {
  return (
    <div className="space-y-4">
      <BackLink />
      <section className={CARD_CLASS}>
        <StateMessage icon={PROBLEM_ICONS[problem.kind]} title={problem.title} text={problem.message} role="alert" bordered={false}>
          <div className="flex flex-wrap justify-center gap-2">
            {problem.retryable && (
              <Button type="button" variant="outline" onClick={onRetry} disabled={retrying} className="gap-2">
                <RefreshCw className={retrying ? "size-4 animate-spin" : "size-4"} />
                Try again
              </Button>
            )}
            {problem.kind === "unauthorized" && (
              <Link href="/signin" className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                Sign in
              </Link>
            )}
            <Link href="/shops" className="inline-flex h-8 items-center rounded-lg px-3 text-sm font-medium text-primary hover:bg-primary/10">
              Back to shops
            </Link>
          </div>
        </StateMessage>
      </section>
    </div>
  );
}

/** One shop's details (view only). The id comes from the address: /shops/<id>. */
export function ShopDetailPage({ id, canUpdate = false, canDelete = false }: { id: string; canUpdate?: boolean; canDelete?: boolean }) {
  const router = useRouter();
  const valid = isValidShopIdentifier(id);
  // `editSession` changes on every open, which gives the edit form a fresh start (new snapshot of the shop).
  const [editSession, setEditSession] = React.useState(0);
  const [editOpen, setEditOpen] = React.useState(false);
  const [statusSession, setStatusSession] = React.useState(0);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const [deleteSession, setDeleteSession] = React.useState(0);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const { data, error, isError, isPending, isFetching, isPlaceholderData, refetch } = useShop(id);

  // An id that cannot exist is never requested.
  if (!valid) return <ProblemView problem={SHOP_NOT_FOUND} onRetry={() => {}} retrying={false} />;

  const problem = isError ? describeShopLoadError(error) : null;
  const shop = data?.data;

  // Nothing to show, or the shop is gone / no longer allowed (even if an older copy is in memory).
  if (problem && (!shop || problem.kind === "not-found" || problem.kind === "forbidden" || problem.kind === "unauthorized")) {
    return <ProblemView problem={problem} onRetry={() => refetch()} retrying={isFetching} />;
  }
  if (!shop) return isPending || isFetching ? <ShopDetailSkeleton /> : <ProblemView problem={SHOP_NOT_FOUND} onRetry={() => {}} retrying={false} />;

  const admin = shop.admin;

  return (
    <div className="space-y-4 sm:space-y-6" aria-busy={isPlaceholderData}>
      <BackLink />

      <div className="flex flex-wrap items-center gap-4">
        <ShopLogo key={shop.logo ?? "no-logo"} shop={shop} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight break-words sm:text-2xl">{shop.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={shop.isActive ? "active" : "blocked"} />
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">{shop.shopCode}</code>
          </div>
        </div>
        {isFetching && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" />}
        {canUpdate && (
          <div className="flex items-center gap-2">
            {/* A blocked shop is read-only on the server, so editing waits until it is unblocked. */}
            <Button
              type="button"
              variant="outline"
              className="h-9 gap-2"
              disabled={!shop.isActive}
              title={shop.isActive ? undefined : "Unblock this shop to edit it"}
              onClick={() => {
                setEditSession((n) => n + 1);
                setEditOpen(true);
              }}
            >
              <Pencil className="size-4" />
              Edit
            </Button>
            <Button
              type="button"
              variant={shop.isActive ? "destructive" : "outline"}
              className="h-9 gap-2"
              onClick={() => {
                setStatusSession((n) => n + 1);
                setStatusOpen(true);
              }}
            >
              {shop.isActive ? <Ban className="size-4" /> : <CheckCircle2 className="size-4" />}
              {shop.isActive ? "Block" : "Unblock"}
            </Button>
            {canDelete && (
              <Button
                type="button"
                variant="outline"
                className="h-9 gap-2 text-destructive hover:text-destructive"
                onClick={() => {
                  setDeleteSession((n) => n + 1);
                  setDeleteOpen(true);
                }}
              >
                <Trash2 className="size-4" />
                Delete
              </Button>
            )}
          </div>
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
          <p>This shop is blocked. Its administrator and staff cannot sign in until it is unblocked, and it cannot be edited.</p>
        </div>
      )}

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        <section className={cn(CARD_CLASS, "p-4 sm:p-6 lg:col-span-2")} aria-label="Shop information">
          <h2 className="text-base font-semibold">Shop information</h2>
          <dl className="mt-2 divide-y divide-border/60">
            <Field label="Shop name">{shop.name}</Field>
            <Field label="Shop code">
              <code className="font-mono text-xs">{shop.shopCode}</code>
            </Field>
            <Field label="Slug">
              <code className="font-mono text-xs">{shop.slug}</code>
            </Field>
            <Field label="Address">{shop.address || <span className="font-normal text-muted-foreground">No address added</span>}</Field>
            <Field label="Status">
              <StatusBadge status={shop.isActive ? "active" : "blocked"} />
            </Field>
            <Field label="Created">{formatShopDateTime(shop.createdAt)}</Field>
            <Field label="Last updated">{formatShopDateTime(shop.updatedAt)}</Field>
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
                  <dd className="min-w-0 break-all">
                    {admin.email ? (
                      <a href={`mailto:${admin.email}`} className="text-primary hover:underline">
                        {admin.email}
                      </a>
                    ) : (
                      EMPTY
                    )}
                  </dd>
                </div>
                <div className="flex items-start gap-2">
                  <Phone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <dd className="min-w-0 break-words">{admin.phoneNumber || EMPTY}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">No administrator is assigned to this shop.</p>
          )}
        </section>
      </div>
      {canUpdate && editSession > 0 && <ShopEditSheet key={`edit-${editSession}`} shop={shop} open={editOpen} onOpenChange={setEditOpen} />}
      {canUpdate && statusSession > 0 && <ShopStatusDialog key={`status-${statusSession}`} shop={shop} open={statusOpen} onOpenChange={setStatusOpen} />}
      {canDelete && deleteSession > 0 && (
        <ShopDeleteDialog key={`delete-${deleteSession}`} shop={shop} open={deleteOpen} onOpenChange={setDeleteOpen} onDeleted={() => router.replace("/shops")} />
      )}
    </div>
  );
}
