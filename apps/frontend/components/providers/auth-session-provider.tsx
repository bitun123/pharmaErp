"use client";

import * as React from "react";
import type { ClientAuthSession } from "@/lib/user";

const AuthSessionContext = React.createContext<ClientAuthSession | null>(null);

/**
 * Provides the server-validated session (user, membership, permissions, shopId)
 * to any client component in the tree without extra `/api/auth/get-session` requests.
 */
export function AuthSessionProvider({
  session,
  children,
}: {
  session: ClientAuthSession;
  children: React.ReactNode;
}) {
  // Prevent stale protected UI from appearing via browser bfcache (e.g. Back button after logout).
  React.useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  return (
    <AuthSessionContext.Provider value={session}>
      {children}
    </AuthSessionContext.Provider>
  );
}

/** Reads the hydrated session inside protected client components. */
export function useAuthSession(): ClientAuthSession {
  const ctx = React.useContext(AuthSessionContext);
  if (!ctx) {
    throw new Error("useAuthSession must be used within an AuthSessionProvider");
  }
  return ctx;
}
