import type { AuthMembership, AuthSession } from "@repo/contracts";
import type { PermissionMap } from "@/lib/permissions";

/** "Alex Morgan" -> "AM"; falls back to "?" for empty or missing names. */
export function getInitials(name?: string | null) {
  const parts = (name ?? "").replace(/^Dr\.?\s+/i, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts.slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

/** "super_admin" / "super-admin" -> "Super Admin"; "" -> "Member". */
export function formatRole(role?: string | null) {
  const clean = (role ?? "").replace(/[_-]+/g, " ").trim();
  if (!clean) return "Member";
  return clean.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** dr.smith@pharma.com -> d***@pharma.com */
export function maskEmail(email: string) {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 1)}***@${domain}`;
}

/** The signed-in user as handed from the server to client components. */
export type CurrentUser = {
  name: string;
  role: string | null;
  permissions: PermissionMap;
};

/** Safe, serializable session slice hydrated from Server Layout into AuthSessionProvider. */
export interface ClientAuthSession {
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
    role: string | null;
  };
  membership: AuthMembership | null;
  permissions: PermissionMap;
  shopId: string | null;
  shopName: string | null;
}

/** Maps the server AuthSession into the safe client session object (no tokens). */
export function toClientAuthSession(session: AuthSession): ClientAuthSession {
  return {
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
      role: session.membership?.role ?? session.user.role ?? null,
    },
    membership: session.membership ?? null,
    permissions: session.membership?.permissions ?? {},
    shopId: session.membership?.shopId ?? null,
    shopName: session.membership?.shopName ?? null,
  };
}
