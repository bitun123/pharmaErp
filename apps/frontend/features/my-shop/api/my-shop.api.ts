import { api } from "@/lib/client";
import type { ShopResponse, UpdateMyShopInput } from "@repo/contracts";

// The signed-in shop admin's own shop (reached through the same-origin /api rewrite).
// The shop always comes from the session on the server: there is never an id in these calls.
const MY_SHOP = "/api/my-shop";

/** The shop this admin runs. */
export function getMyShop(signal?: AbortSignal) {
  return api.get<ShopResponse>(MY_SHOP, { signal });
}

/**
 * Changes the shop's name, address or logo. Send only the fields that changed. For `address` and
 * `logoFileId`, null clears the value and leaving the key out keeps it. The slug, status and admin
 * can only be changed by a Super Administrator.
 */
export function updateMyShop(input: UpdateMyShopInput) {
  return api.patch<ShopResponse>(MY_SHOP, input);
}
