import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { AuthSession } from "@repo/contracts";
import { SUPER_ADMIN_AREA_PERMISSION, SUPER_ADMIN_HOME, hasPermission, landingPathFor } from "@/lib/permissions";

/**
 * Data Access Layer: the one place the server reads the session.
 * The backend is the source of truth. We forward the browser's cookies to it.
 * Cached per request, so layouts and pages can both call it without a second fetch.
 *
 * Returns null when there is no valid session. A backend outage THROWS (error.tsx
 * shows a Retry) so an outage is never mistaken for a logout.
 */
export const getSession = cache(async (): Promise<AuthSession | null> => {
  const cookieHeader = (await cookies()).toString();
  if (!cookieHeader) return null;

  const backendUrl = process.env.BACKEND_URL?.trim().replace(/\/+$/, "");
  if (!backendUrl) throw new Error("BACKEND_URL is not set.");

  const response = await fetch(`${backendUrl}/api/auth/get-session`, {
    headers: { cookie: cookieHeader },
    cache: "no-store",
  });

  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`Session check failed (${response.status}).`);

  // Better Auth answers 200 with a null body when there is no session.
  return ((await response.json().catch(() => null)) as AuthSession | null) ?? null;
});

/** Signed in and email verified, otherwise redirects to sign-in. */
export async function requireUser(): Promise<AuthSession> {
  const session = await getSession();
  if (!session) redirect("/signin");
  // The backend refuses to sign in unverified emails, so this is only a safety net.
  if (!session.user.emailVerified) redirect("/signin");
  return session;
}

export interface RequirePermissionOptions {
  /** When true, requires a valid `membership.shopId` (redirects to /signin if missing). */
  requireShopId?: boolean;
}

/**
 * requireUser() plus a permission check. Users without it go to where they belong: a shop admin to their own
 * area, anyone else to the "no access" page (so there is no extra hop through /forbidden).
 */
export async function requirePermission(
  permission: string,
  options?: RequirePermissionOptions,
): Promise<AuthSession> {
  const session = await requireUser();
  const permissions = session.membership?.permissions ?? {};
  if (!hasPermission(permissions, permission)) redirect(landingPathFor(permissions));

  if (options?.requireShopId && !session.membership?.shopId) {
    // Super Admins have "*" wildcard permission and no single shopId; send them to their home instead of signing out.
    if (hasPermission(permissions, SUPER_ADMIN_AREA_PERMISSION)) {
      redirect(SUPER_ADMIN_HOME);
    }
    redirect("/signin");
  }

  return session;
}

/**
 * requireUser() plus a permission and shopId check for the shop admin area.
 */
export async function requireAdminAreaPermission(permission: string): Promise<AuthSession> {
  return requirePermission(permission, { requireShopId: true });
}
