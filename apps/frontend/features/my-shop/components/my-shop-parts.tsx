"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, Ban, RefreshCw, SearchX, ShieldAlert, Store, WifiOff } from "lucide-react";
import type { Shop } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { CARD_CLASS, StateMessage } from "@/features/shops/components/shop-parts";
import type { ShopLoadProblem } from "@/features/shops/lib/shop-detail";
import { cn } from "@/lib/utils";

/** Small pieces shared by the admin's Overview and My Shop screens. */

const PROBLEM_ICONS: Record<ShopLoadProblem["kind"], typeof Store> = {
  "not-found": SearchX,
  unauthorized: ShieldAlert,
  forbidden: ShieldAlert,
  network: WifiOff,
  server: AlertCircle,
};

/** The shop's logo, or an icon when there is none or the image cannot be loaded. */
export function MyShopLogo({ shop }: { shop: Pick<Shop, "logo" | "name" | "isActive"> }) {
  const [failed, setFailed] = React.useState(false);
  const Icon = shop.isActive ? Store : Ban;

  if (shop.logo && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote ImageKit URL; no next/image config needed
      <img
        src={shop.logo}
        alt={`${shop.name} logo`}
        referrerPolicy="no-referrer"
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

/** One label and value row inside a details card. */
export function InfoField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm font-medium break-words">{children}</dd>
    </div>
  );
}

/** Why the shop could not be shown, with a Retry when trying again can help. */
export function MyShopProblem({ problem, onRetry, retrying }: { problem: ShopLoadProblem; onRetry: () => void; retrying: boolean }) {
  return (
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
        </div>
      </StateMessage>
    </section>
  );
}

/** Placeholder while the shop loads. */
export function MyShopSkeleton() {
  return (
    <div role="status" aria-label="Loading your shop" className="space-y-4 sm:space-y-6">
      <div className="flex items-center gap-4">
        <div className="size-16 animate-pulse rounded-xl bg-muted" />
        <div className="space-y-2">
          <div className="h-6 w-48 animate-pulse rounded bg-muted" />
          <div className="h-4 w-28 animate-pulse rounded bg-muted" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-24 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
