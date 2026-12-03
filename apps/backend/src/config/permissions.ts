export const SHOP_PERMISSIONS = {
  CREATE: "shop:create",
  READ: "shop:read",
  UPDATE: "shop:update",
  DELETE: "shop:delete",
} as const;

// The shop admin's own shop only. The shop always comes from the session (membership.shopId), never from the request.
export const SHOP_OWN_PERMISSIONS = {
  READ: "shop:read-own",
  UPDATE: "shop:update-own",
} as const;

// Managing the staff of the caller's own shop.
export const STAFF_PERMISSIONS = {
  CREATE: "staff:create",
  READ: "staff:read",
  UPDATE: "staff:update", // also covers blocking and unblocking a staff member
  DELETE: "staff:delete",
} as const;

// The medicine catalog of the caller's own shop. Staff only get these when their admin grants them.
export const INVENTORY_PERMISSIONS = {
  READ: "inventory:read",
  CREATE: "inventory:create",
  UPDATE: "inventory:update",
  DELETE: "inventory:delete",
} as const;

export const MEDIA_PERMISSIONS = {
  UPLOAD: "media:upload",
  READ: "media:read",
  DELETE: "media:delete",
  // Direct browser-to-ImageKit uploads skip this server's file checks, so this is kept apart from UPLOAD.
  DIRECT_UPLOAD: "media:direct-upload",
} as const;

export const VENDOR_PERMISSIONS = {
  CREATE: "vendor:create",
  READ: "vendor:read",
  UPDATE: "vendor:update",
} as const;

export const PURCHASE_PERMISSIONS = {
  CREATE: "purchase:create",
  READ: "purchase:read",
  UPDATE: "purchase:update",
  APPROVE: "purchase:approve",
} as const;

export type Permission =
  | (typeof SHOP_PERMISSIONS)[keyof typeof SHOP_PERMISSIONS]
  | (typeof SHOP_OWN_PERMISSIONS)[keyof typeof SHOP_OWN_PERMISSIONS]
  | (typeof STAFF_PERMISSIONS)[keyof typeof STAFF_PERMISSIONS]
  | (typeof INVENTORY_PERMISSIONS)[keyof typeof INVENTORY_PERMISSIONS]
  | (typeof MEDIA_PERMISSIONS)[keyof typeof MEDIA_PERMISSIONS]
  | (typeof VENDOR_PERMISSIONS)[keyof typeof VENDOR_PERMISSIONS]
  | (typeof PURCHASE_PERMISSIONS)[keyof typeof PURCHASE_PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = [
  ...Object.values(SHOP_PERMISSIONS),
  ...Object.values(SHOP_OWN_PERMISSIONS),
  ...Object.values(STAFF_PERMISSIONS),
  ...Object.values(INVENTORY_PERMISSIONS),
  ...Object.values(MEDIA_PERMISSIONS),
  ...Object.values(VENDOR_PERMISSIONS),
  ...Object.values(PURCHASE_PERMISSIONS),
];

// Default permission template per role. It only seeds Membership.permissions;
// authorization reads the membership (see authenticate + authorize middlewares).
export const SHOP_ROLE_PERMISSIONS = {
  SUPER_ADMIN: [
    SHOP_PERMISSIONS.CREATE,
    SHOP_PERMISSIONS.READ,
    SHOP_PERMISSIONS.UPDATE,
    SHOP_PERMISSIONS.DELETE,
    MEDIA_PERMISSIONS.UPLOAD,
    MEDIA_PERMISSIONS.READ,
    MEDIA_PERMISSIONS.DELETE,
    MEDIA_PERMISSIONS.DIRECT_UPLOAD,
  ],

  // A shop admin: their own shop, their own staff, their inventory, and logo upload through the checked endpoint only.
  ADMIN: [
    SHOP_OWN_PERMISSIONS.READ,
    SHOP_OWN_PERMISSIONS.UPDATE,
    STAFF_PERMISSIONS.CREATE,
    STAFF_PERMISSIONS.READ,
    STAFF_PERMISSIONS.UPDATE,
    STAFF_PERMISSIONS.DELETE,
    INVENTORY_PERMISSIONS.READ,
    INVENTORY_PERMISSIONS.CREATE,
    INVENTORY_PERMISSIONS.UPDATE,
    INVENTORY_PERMISSIONS.DELETE,
    VENDOR_PERMISSIONS.CREATE,
    VENDOR_PERMISSIONS.READ,
    VENDOR_PERMISSIONS.UPDATE,
    PURCHASE_PERMISSIONS.CREATE,
    PURCHASE_PERMISSIONS.READ,
    PURCHASE_PERMISSIONS.UPDATE,
    PURCHASE_PERMISSIONS.APPROVE,
    MEDIA_PERMISSIONS.UPLOAD,
  ],

  STAFF: [],
} as const;

// The only permissions a shop admin may give to staff (and only ones the admin holds themselves).
// Grows with each pharmacy feature that staff can be given access to.
export const STAFF_GRANTABLE_PERMISSIONS: readonly Permission[] = [
  ...Object.values(INVENTORY_PERMISSIONS),
  VENDOR_PERMISSIONS.READ,
  PURCHASE_PERMISSIONS.CREATE,
  PURCHASE_PERMISSIONS.READ,
  PURCHASE_PERMISSIONS.UPDATE,
];

export type RoleKey = keyof typeof SHOP_ROLE_PERMISSIONS;

export const isValidPermission = (value: string): value is Permission =>
  (ALL_PERMISSIONS as readonly string[]).includes(value);

export const isRoleKey = (value: unknown): value is RoleKey =>
  typeof value === "string" && Object.hasOwn(SHOP_ROLE_PERMISSIONS, value);

/** Permission map ({ "shop:read": true, ... }) for a role's default template. */
export const buildPermissions = (role: RoleKey): Record<string, true> =>
  Object.fromEntries(
    (SHOP_ROLE_PERMISSIONS[role] as readonly string[]).map((p) => [p, true]),
  );
