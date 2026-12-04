/** Permission map returned by the backend session ({ "shop:read": true, "*": true, ... }). */
export type PermissionMap = Record<string, boolean | "all">;

/**
 * True when the map grants `required`, directly or through the "*" wildcard.
 * Mirrors the backend rule (membership.service.ts hasPermission). Use it to show or
 * hide UI only: the backend checks every request again, so this is never the security.
 */
export const hasPermission = (permissions: PermissionMap, required: string): boolean =>
  permissions["*"] === true || permissions[required] === true;

/** The permission that allows registering a new shop. */
export const SHOP_CREATE_PERMISSION = "shop:create";

/** The permission that allows editing a shop. */
export const SHOP_UPDATE_PERMISSION = "shop:update";

/** The permission that allows deleting a shop. */
export const SHOP_DELETE_PERMISSION = "shop:delete";

/** The permission that opens the Super Admin area. */
export const SUPER_ADMIN_AREA_PERMISSION = "shop:read";

/** The permission that opens the shop admin's own area (their own shop only). */
export const SHOP_ADMIN_AREA_PERMISSION = "shop:read-own";

/** The permission that allows a shop admin to edit their own shop. */
export const SHOP_UPDATE_OWN_PERMISSION = "shop:update-own";

/** Managing the staff of the admin's own shop. */
export const STAFF_READ_PERMISSION = "staff:read";
export const STAFF_CREATE_PERMISSION = "staff:create";
export const STAFF_UPDATE_PERMISSION = "staff:update"; // also covers blocking and unblocking
export const STAFF_DELETE_PERMISSION = "staff:delete";

/** Shop medicine catalog & stock management. */
export const INVENTORY_READ_PERMISSION = "inventory:read";
export const INVENTORY_CREATE_PERMISSION = "inventory:create";
export const INVENTORY_UPDATE_PERMISSION = "inventory:update";
export const INVENTORY_DELETE_PERMISSION = "inventory:delete";

/** Shop vendors & purchase invoices / bill OCR. */
export const VENDOR_READ_PERMISSION = "vendor:read";
export const VENDOR_CREATE_PERMISSION = "vendor:create";
export const VENDOR_UPDATE_PERMISSION = "vendor:update";

export const PURCHASE_READ_PERMISSION = "purchase:read";
export const PURCHASE_CREATE_PERMISSION = "purchase:create";
export const PURCHASE_UPDATE_PERMISSION = "purchase:update";
export const PURCHASE_APPROVE_PERMISSION = "purchase:approve";

/** Home screens, one per kind of user. */
export const SUPER_ADMIN_HOME = "/dashboard";
export const SHOP_ADMIN_HOME = "/admin";
export const NO_ACCESS_PATH = "/forbidden";

/**
 * The pages of the shop area and the permission each one needs, in the order they are offered. This one list drives
 * the sidebar, the landing page and the area gate, so they cannot drift apart. Each page still checks its own
 * permission on the server (the area gate only decides who may come in at all).
 */
export const ADMIN_AREA_ROUTES = [
  { href: "/admin", permission: SHOP_ADMIN_AREA_PERMISSION },
  { href: "/admin/shop", permission: SHOP_ADMIN_AREA_PERMISSION },
  { href: "/admin/staff", permission: STAFF_READ_PERMISSION },
  { href: "/admin/vendors", permission: VENDOR_READ_PERMISSION },
  { href: "/admin/purchases", permission: PURCHASE_READ_PERMISSION },
  { href: "/admin/medicines", permission: INVENTORY_READ_PERMISSION },
  { href: "/admin/stock", permission: INVENTORY_READ_PERMISSION },
] as const;

/** The first shop-area page this person may open, or null when none is allowed. */
export const firstAdminAreaPath = (permissions: PermissionMap): string | null =>
  ADMIN_AREA_ROUTES.find((route) => hasPermission(permissions, route.permission))?.href ?? null;

/** True when at least one page of the shop area is allowed (a shop admin, or staff given some access). */
export const canEnterAdminArea = (permissions: PermissionMap): boolean => firstAdminAreaPath(permissions) !== null;

/**
 * Where a signed-in person belongs: the Super Admin area, the first shop-area page they may open (a shop admin gets
 * the Overview, staff get the first page their admin turned on), or the "no access" page.
 * The Super Admin check comes first, so a Super Admin always lands exactly where they did before.
 */
export const landingPathFor = (permissions: PermissionMap): string => {
  if (hasPermission(permissions, SUPER_ADMIN_AREA_PERMISSION)) return SUPER_ADMIN_HOME;
  return firstAdminAreaPath(permissions) ?? NO_ACCESS_PATH;
};
