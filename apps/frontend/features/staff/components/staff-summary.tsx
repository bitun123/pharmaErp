"use client";

import Link from "next/link";
import { Ban, CheckCircle2, RefreshCw, Users, type LucideIcon } from "lucide-react";
import { CARD_CLASS } from "@/features/shops/components/shop-parts";
import { cn } from "@/lib/utils";
import { useStaffCount, type StaffCountKey } from "../hooks/useStaff";

const STATS: { key: StaffCountKey; label: string; icon: LucideIcon; tone: string }[] = [
  { key: "total", label: "Total staff", icon: Users, tone: "bg-team/15 text-team" },
  { key: "active", label: "Active staff", icon: CheckCircle2, tone: "bg-attendance/15 text-attendance" },
  { key: "blocked", label: "Blocked staff", icon: Ban, tone: "bg-danger/15 text-danger" },
];

function CountTile({ stat }: { stat: (typeof STATS)[number] }) {
  const { data, isPending, isError, isFetching, refetch } = useStaffCount(stat.key);
  const Icon = stat.icon;

  return (
    <div className={cn(CARD_CLASS, "flex items-start gap-3 p-4")}>
      <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", stat.tone)}>
        <Icon className="size-4" />
      </div>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{stat.label}</p>
        {/* Never a made-up number: a bar while loading, a dash and Retry when the count could not be loaded. */}
        {isPending ? (
          <div role="status" aria-label={`Loading ${stat.label}`} className="mt-1.5 h-6 w-12 animate-pulse rounded bg-muted" />
        ) : data === undefined ? (
          <div className="mt-1 flex items-center gap-2">
            <p className="text-xl font-bold text-muted-foreground" aria-label={`${stat.label} unavailable`}>
              —
            </p>
            {isError && (
              <button
                type="button"
                onClick={() => refetch()}
                disabled={isFetching}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw className={cn("size-3", isFetching && "animate-spin")} />
                Retry
              </button>
            )}
          </div>
        ) : (
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums">{data.toLocaleString()}</p>
        )}
      </div>
    </div>
  );
}

/** Real staff numbers for the admin Overview, counted by the backend. */
export function StaffSummary() {
  return (
    <section aria-label="Staff summary" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Staff</h2>
        <Link href="/admin/staff" className="text-sm font-medium text-primary hover:underline">
          Manage staff
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        {STATS.map((stat) => (
          <CountTile key={stat.key} stat={stat} />
        ))}
      </div>
    </section>
  );
}
