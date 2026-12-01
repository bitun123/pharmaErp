import { AdminOverviewPage } from "@/features/my-shop/page/admin-overview-page";
import { requireAdminAreaPermission } from "@/lib/dal";
import { SHOP_ADMIN_AREA_PERMISSION, STAFF_READ_PERMISSION, hasPermission } from "@/lib/permissions";

export const metadata = { title: "Overview | Pharma ERP" };

export default async function AdminHomePage() {
  // Same server-side check as the layout: layouts do not re-run on navigation.
  const session = await requireAdminAreaPermission(SHOP_ADMIN_AREA_PERMISSION);
  const canReadStaff = hasPermission(session.membership?.permissions ?? {}, STAFF_READ_PERMISSION);

  return <AdminOverviewPage canReadStaff={canReadStaff} />;
}
