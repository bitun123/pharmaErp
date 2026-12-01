"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";

/** Shown when something in the page failed, usually the server could not check the session (e.g. backend down). The user stays signed in. */
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // The browser console gets the real error, so a failure is never a mystery.
  React.useEffect(() => {
    console.error("Dashboard page error:", error);
  }, [error]);

  return (
    <div role="alert" className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-sm text-muted-foreground">
        We couldn&apos;t load your account. Check your connection and try again.
      </p>
      {/* Development only: the real reason. Production keeps the friendly message above. */}
      {process.env.NODE_ENV !== "production" && (
        <pre className="max-w-2xl overflow-auto rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-left text-xs whitespace-pre-wrap text-destructive">
          {error.message}
          {error.digest ? `\n(digest: ${error.digest})` : ""}
        </pre>
      )}
      <button
        type="button"
        onClick={reset}
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        <RefreshCw className="size-4" />
        Try again
      </button>
    </div>
  );
}
