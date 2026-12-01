import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/admin-shell";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { requireAdminAreaPermission } from "@/lib/dal";
import { SHOP_ADMIN_AREA_PERMISSION } from "@/lib/permissions";
import { toClientAuthSession } from "@/lib/user";

// Checks the session on the server before anything renders, then reads the sidebar's
// saved open/collapsed state (cookie set by the shadcn sidebar).
async function AuthorizedAdminShell({ children }: { children: ReactNode }) {
  const session = await requireAdminAreaPermission(SHOP_ADMIN_AREA_PERMISSION);
  const store = await cookies();
  const defaultOpen = store.get("sidebar_state")?.value !== "false";

  return (
    <AdminShell
      defaultOpen={defaultOpen}
      session={toClientAuthSession(session)}
    >
      {children}
    </AdminShell>
  );
}

// NOTE: layouts do not re-run on client navigation, so every page in this group must
// also call requireAdminAreaPermission() itself.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <AuthorizedAdminShell>{children}</AuthorizedAdminShell>
    </Suspense>
  );
}
