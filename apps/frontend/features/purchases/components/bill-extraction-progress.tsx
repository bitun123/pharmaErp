"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";

const STEPS = ["Reading the bill photo", "Finding the item table", "Checking quantities, batches and prices"];
// The reading is one background job with no progress reports, so the steps move on a timer. They only show activity,
// never a percentage. The page itself switches to the draft the moment the job finishes.
const SECONDS_PER_STEP = 4;
const SLOW_AFTER_SECONDS = 60;

/** A placeholder block with a light band moving across it, so the page looks busy rather than frozen. */
function ShimmerBlock({ className }: { className: string }) {
  return (
    <div className={`h-7 animate-bill-shimmer rounded-md bg-linear-to-r from-muted via-foreground/10 to-muted bg-[length:200%_100%] ${className}`} />
  );
}

/** Seconds since `since`. Never negative, and 0 when the date cannot be read (browser and server clocks can differ). */
function useElapsedSeconds(since: Date | string): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const elapsed = Math.floor((now - new Date(since).getTime()) / 1000);
  return Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
}

/**
 * Shown in place of the item list while the bill is being read: one slim row with the current step and a thin bar.
 * The scan beam over the bill photo is the main animation, so this stays small.
 */
export function BillExtractionProgress({ since }: { since: Date | string }) {
  const elapsed = useElapsedSeconds(since);
  const active = Math.min(STEPS.length - 1, Math.floor(elapsed / SECONDS_PER_STEP));
  const isSlow = elapsed >= SLOW_AFTER_SECONDS;

  return (
    <div role="status" aria-live="polite" className="space-y-2 motion-reduce:[&_*]:animate-none">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex min-w-0 items-center gap-2">
          <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
          <span key={active} className="animate-in truncate font-medium duration-300 fade-in">
            {STEPS[active]}
          </span>
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          Step {active + 1} of {STEPS.length}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out"
          style={{ width: `${((active + 1) / STEPS.length) * 100}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {isSlow
          ? "This is taking longer than usual. You can leave this page: the bill keeps reading, and a stuck one is marked failed after 20 minutes so you can retry."
          : "This page updates by itself."}
      </p>

      <div className="space-y-2 pt-2" aria-hidden="true">
        {[0, 1, 2, 3].map((row) => (
          <div
            key={row}
            className="grid animate-in grid-cols-12 gap-2 rounded-lg border p-2 duration-500 fade-in slide-in-from-bottom-2 fill-mode-backwards"
            style={{ animationDelay: `${row * 150}ms` }}
          >
            <ShimmerBlock className="col-span-5" />
            <ShimmerBlock className="col-span-3" />
            <ShimmerBlock className="col-span-2" />
            <ShimmerBlock className="col-span-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
