import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { MedicinesView } from "@/features/inventory/components/medicines-view";
import { requireAdminAreaPermission } from "@/lib/dal";
import {
  INVENTORY_CREATE_PERMISSION,
  INVENTORY_DELETE_PERMISSION,
  INVENTORY_READ_PERMISSION,
  INVENTORY_UPDATE_PERMISSION,
  hasPermission,
} from "@/lib/permissions";

export const metadata = { title: "Medicines | Pharma ERP" };

export default async function AdminMedicinesPage() {
  const session = await requireAdminAreaPermission(INVENTORY_READ_PERMISSION);
  const permissions = session.membership?.permissions ?? {};

  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <MedicinesView
        canCreate={hasPermission(permissions, INVENTORY_CREATE_PERMISSION)}
        canUpdate={hasPermission(permissions, INVENTORY_UPDATE_PERMISSION)}
        canDelete={hasPermission(permissions, INVENTORY_DELETE_PERMISSION)}
      />
    </Suspense>
  );
}
