import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { StockView } from "@/features/inventory/components/stock-view";
import { requireAdminAreaPermission } from "@/lib/dal";
import { INVENTORY_READ_PERMISSION, INVENTORY_UPDATE_PERMISSION, hasPermission } from "@/lib/permissions";

export const metadata = { title: "Batch Stock | Pharma ERP" };

export default async function AdminStockPage() {
  const session = await requireAdminAreaPermission(INVENTORY_READ_PERMISSION);
  const permissions = session.membership?.permissions ?? {};

  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <StockView canUpdate={hasPermission(permissions, INVENTORY_UPDATE_PERMISSION)} />
    </Suspense>
  );
}
