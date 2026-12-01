"use client";

import { Ban, CheckCircle2, RefreshCw, Store } from "lucide-react";
import { useShopCount, type ShopCountKey } from "@/features/shops/hooks/useShops";
import { cn } from "@/lib/utils";

type Stat = {
  key: ShopCountKey;
  label: string;
  icon: typeof Store;
  /** Matches a semantic color token: team, attendance, danger. */
  tone: "team" | "attendance" | "danger";
};

// The numbers are real: they are counted by the backend (see useShopCount).
const STATS: Stat[] = [
  { key: "total", label: "Total Shops", icon: Store, tone: "team" },
  { key: "active", label: "Active Shops", icon: CheckCircle2, tone: "attendance" },
  { key: "blocked", label: "Blocked Shops", icon: Ban, tone: "danger" },
];

// Full class names so Tailwind can see them.
const TONES: Record<Stat["tone"], string> = {
  team: "bg-team/15 text-team",
  attendance: "bg-attendance/15 text-attendance",
  danger: "bg-danger/15 text-danger",
};

// 1px outer border, transparent until hover, then in the icon's color.
const CARD_BORDERS: Record<Stat["tone"], string> = {
  team: "hover:border-team",
  attendance: "hover:border-attendance",
  danger: "hover:border-danger",
};

function StatCard({ stat }: { stat: Stat }) {
  const { data, isPending, isError, isFetching, refetch } = useShopCount(stat.key);
  const Icon = stat.icon;

  return (
    <div
      className={cn(
        "rounded-xl border border-transparent bg-card p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06),0_6px_20px_rgba(15,23,42,0.07)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.5),0_6px_20px_rgba(0,0,0,0.35)] transition-[border-color,box-shadow] duration-200 hover:shadow-[0_2px_6px_rgba(15,23,42,0.08),0_10px_28px_rgba(15,23,42,0.1)]",
        CARD_BORDERS[stat.tone],
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="truncate text-sm text-muted-foreground">{stat.label}</p>
        <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", TONES[stat.tone])}>
          <Icon className="size-4" />
        </div>
      </div>

      {/* Never a made-up number: a bar while loading, a dash and Retry when the count could not be loaded. */}
      {isPending ? (
        <div role="status" aria-label={`Loading ${stat.label}`} className="mt-2.5 h-7 w-16 animate-pulse rounded bg-muted" />
      ) : data === undefined ? (
        <div className="mt-1.5 flex items-center gap-2">
          <p className="text-2xl font-bold tracking-tight text-muted-foreground" aria-label={`${stat.label} unavailable`}>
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
        <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums">{data.toLocaleString()}</p>
      )}
    </div>
  );
}

export function StatCards() {
  return (
    <section aria-label="Overview" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
      {STATS.map((stat) => (
        <StatCard key={stat.key} stat={stat} />
      ))}
    </section>
  );
}
