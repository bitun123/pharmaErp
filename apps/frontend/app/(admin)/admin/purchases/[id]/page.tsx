import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PurchaseDetailView } from "@/features/purchases/components/purchase-detail-view";
import { requireAdminAreaPermission } from "@/lib/dal";
import {
  PURCHASE_APPROVE_PERMISSION,
  PURCHASE_CREATE_PERMISSION,
  PURCHASE_READ_PERMISSION,
  PURCHASE_UPDATE_PERMISSION,
  VENDOR_CREATE_PERMISSION,
  hasPermission,
} from "@/lib/permissions";

export const metadata = { title: "Purchase Review | Pharma ERP" };

export default async function AdminPurchaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAdminAreaPermission(PURCHASE_READ_PERMISSION);
  const permissions = session.membership?.permissions ?? {};
  const { id } = await params;

  return (
    <Suspense fallback={<Skeleton className="h-[520px] w-full" />}>
      <PurchaseDetailView
        invoiceId={id}
        canCreate={hasPermission(permissions, PURCHASE_CREATE_PERMISSION)}
        canUpdate={hasPermission(permissions, PURCHASE_UPDATE_PERMISSION)}
        canApprove={hasPermission(permissions, PURCHASE_APPROVE_PERMISSION)}
        canCreateVendor={hasPermission(permissions, VENDOR_CREATE_PERMISSION)}
      />
    </Suspense>
  );
}
