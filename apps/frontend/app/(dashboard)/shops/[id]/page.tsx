import { ShopDetailPage } from "@/features/shops/page/shop-detail-page";
import { requirePermission } from "@/lib/dal";
import { SHOP_DELETE_PERMISSION, SHOP_UPDATE_PERMISSION, SUPER_ADMIN_AREA_PERMISSION, hasPermission } from "@/lib/permissions";

export const metadata = { title: "Shop details | Pharma ERP" };

export default async function ShopDetailsRoute({ params }: { params: Promise<{ id: string }> }) {
  // Same server-side check as the other pages: layouts do not re-run on navigation.
  const session = await requirePermission(SUPER_ADMIN_AREA_PERMISSION);
  const canUpdate = hasPermission(session.membership?.permissions ?? {}, SHOP_UPDATE_PERMISSION);
  const canDelete = hasPermission(session.membership?.permissions ?? {}, SHOP_DELETE_PERMISSION);
  const { id } = await params;

  return <ShopDetailPage id={id} canUpdate={canUpdate} canDelete={canDelete} />;
}
