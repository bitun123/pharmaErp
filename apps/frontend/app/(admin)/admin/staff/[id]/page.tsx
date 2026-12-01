import { StaffDetailPage } from "@/features/staff/page/staff-detail-page";
import { requireAdminAreaPermission } from "@/lib/dal";
import { STAFF_DELETE_PERMISSION, STAFF_READ_PERMISSION, STAFF_UPDATE_PERMISSION, hasPermission } from "@/lib/permissions";

export const metadata = { title: "Staff details | Pharma ERP" };

export default async function AdminStaffDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  // Same server-side check as the other pages: layouts do not re-run on navigation.
  const session = await requireAdminAreaPermission(STAFF_READ_PERMISSION);
  const permissions = session.membership?.permissions ?? {};
  const { id } = await params;

  return (
    <StaffDetailPage
      id={id}
      canUpdate={hasPermission(permissions, STAFF_UPDATE_PERMISSION)}
      canDelete={hasPermission(permissions, STAFF_DELETE_PERMISSION)}
    />
  );
}
