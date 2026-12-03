import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { VendorsView } from "@/features/vendors/components/vendors-view";
import { requireAdminAreaPermission } from "@/lib/dal";
import {
  VENDOR_CREATE_PERMISSION,
  VENDOR_READ_PERMISSION,
  VENDOR_UPDATE_PERMISSION,
  hasPermission,
} from "@/lib/permissions";

export const metadata = { title: "Vendors | Pharma ERP" };

export default async function AdminVendorsPage() {
  const session = await requireAdminAreaPermission(VENDOR_READ_PERMISSION);
  const permissions = session.membership?.permissions ?? {};

  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <VendorsView
        canCreate={hasPermission(permissions, VENDOR_CREATE_PERMISSION)}
        canUpdate={hasPermission(permissions, VENDOR_UPDATE_PERMISSION)}
      />
    </Suspense>
  );
}
