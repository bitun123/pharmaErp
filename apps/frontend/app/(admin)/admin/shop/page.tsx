import { MyShopPage } from "@/features/my-shop/page/my-shop-page";
import { requireAdminAreaPermission } from "@/lib/dal";
import { SHOP_ADMIN_AREA_PERMISSION, SHOP_UPDATE_OWN_PERMISSION, hasPermission } from "@/lib/permissions";

export const metadata = { title: "My Shop | Pharma ERP" };

export default async function AdminShopPage() {
  const session = await requireAdminAreaPermission(SHOP_ADMIN_AREA_PERMISSION);
  const canUpdate = hasPermission(session.membership?.permissions ?? {}, SHOP_UPDATE_OWN_PERMISSION);

  return <MyShopPage canUpdate={canUpdate} />;
}
