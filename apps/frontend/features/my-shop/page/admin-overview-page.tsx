"use client";

import Link from "next/link";
import { AlertCircle, Ban, CalendarDays, Hash, Loader2, Phone, Store, type LucideIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CARD_CLASS, StatusBadge, formatShopDate } from "@/features/shops/components/shop-parts";
import { describeShopLoadError } from "@/features/shops/lib/shop-detail";
import { cn } from "@/lib/utils";
import { StaffSummary } from "@/features/staff/components/staff-summary";
import { useMyShop } from "../hooks/useMyShop";
import { MyShopLogo, MyShopProblem, MyShopSkeleton } from "../components/my-shop-parts";

function Tile({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className={cn(CARD_CLASS, "flex items-start gap-3 p-4")}>
      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </div>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        <div className="mt-1 text-sm font-semibold break-words">{children}</div>
      </div>
    </div>
  );
}

/** The shop admin's home: a summary of their own shop. Everything shown comes from the server. */
export function AdminOverviewPage({ canReadStaff = false }: { canReadStaff?: boolean }) {
  const { data, error, isError, isPending, isFetching, refetch } = useMyShop();
  const shop = data?.data;
  const problem = isError ? describeShopLoadError(error) : null;

  // Nothing to show, or the shop is gone / no longer allowed (even if an older copy is in memory).
  if (problem && (!shop || problem.kind === "not-found" || problem.kind === "forbidden" || problem.kind === "unauthorized")) {
    return <MyShopProblem problem={problem} onRetry={() => refetch()} retrying={isFetching} />;
  }
  if (!shop) return isPending || isFetching ? <MyShopSkeleton /> : <MyShopProblem problem={describeShopLoadError(null)} onRetry={() => refetch()} retrying={false} />;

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
        <Link href="/admin/shop" className={cn(buttonVariants({ variant: "outline" }), "h-9 gap-2")}>
          <Store className="size-4" />
          View my shop
        </Link>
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

      <section aria-label="Shop summary" className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <Tile icon={Hash} label="Shop code">
          <code className="font-mono text-xs">{shop.shopCode}</code>
        </Tile>
        <Tile icon={Store} label="Status">
          <StatusBadge status={shop.isActive ? "active" : "blocked"} />
        </Tile>
        <Tile icon={Phone} label="Contact number">
          {shop.admin?.phoneNumber || <span className="font-normal text-muted-foreground">Not added</span>}
        </Tile>
        <Tile icon={CalendarDays} label="Created">
          {formatShopDate(shop.createdAt)}
        </Tile>
      </section>

      {canReadStaff && <StaffSummary />}
    </div>
  );
}
