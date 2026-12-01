import { Suspense } from "react";
import { StaffRowsSkeleton } from "@/features/staff/components/staff-skeletons";
import { StaffListPage } from "@/features/staff/page/staff-list-page";
import { requireAdminAreaPermission } from "@/lib/dal";
import {
  STAFF_CREATE_PERMISSION,
  STAFF_DELETE_PERMISSION,
  STAFF_READ_PERMISSION,
  STAFF_UPDATE_PERMISSION,
  hasPermission,
} from "@/lib/permissions";

export const metadata = { title: "Staff | Pharma ERP" };

export default async function AdminStaffPage() {
  // Same server-side check as the layout: layouts do not re-run on navigation.
  const session = await requireAdminAreaPermission(STAFF_READ_PERMISSION);
  const permissions = session.membership?.permissions ?? {};

  // useSearchParams (inside StaffListPage) must sit under a Suspense boundary.
  return (
    <Suspense
      fallback={
        <section className="overflow-hidden rounded-2xl bg-card shadow-[0_1px_3px_rgba(15,23,42,0.06),0_6px_20px_rgba(15,23,42,0.07)]">
          <StaffRowsSkeleton />
        </section>
      }
    >
      <StaffListPage
        canCreate={hasPermission(permissions, STAFF_CREATE_PERMISSION)}
        canUpdate={hasPermission(permissions, STAFF_UPDATE_PERMISSION)}
        canDelete={hasPermission(permissions, STAFF_DELETE_PERMISSION)}
      />
    </Suspense>
  );
}
