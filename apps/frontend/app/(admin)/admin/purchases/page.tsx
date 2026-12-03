import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PurchasesView } from "@/features/purchases/components/purchases-view";
import { requireAdminAreaPermission } from "@/lib/dal";
import { PURCHASE_CREATE_PERMISSION, PURCHASE_READ_PERMISSION, hasPermission } from "@/lib/permissions";

export const metadata = { title: "Purchases | Pharma ERP" };

export default async function AdminPurchasesPage() {
  const session = await requireAdminAreaPermission(PURCHASE_READ_PERMISSION);
  const permissions = session.membership?.permissions ?? {};

  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <PurchasesView canCreate={hasPermission(permissions, PURCHASE_CREATE_PERMISSION)} />
    </Suspense>
  );
}
