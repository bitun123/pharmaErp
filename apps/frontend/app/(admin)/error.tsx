"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";

/** Shown when something in an admin page failed, usually the server could not check the session (e.g. backend down). The user stays signed in. */
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  React.useEffect(() => {
    console.error("Admin page error:", error);
  }, [error]);

  return (
    <div role="alert" className="flex min-h-[60svh] flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-sm text-muted-foreground">We couldn&apos;t load your account. Check your connection and try again.</p>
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
