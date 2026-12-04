import {
  INVENTORY_CREATE_PERMISSION,
  INVENTORY_DELETE_PERMISSION,
  INVENTORY_READ_PERMISSION,
  INVENTORY_UPDATE_PERMISSION,
  PURCHASE_CREATE_PERMISSION,
  PURCHASE_READ_PERMISSION,
  PURCHASE_UPDATE_PERMISSION,
  VENDOR_READ_PERMISSION,
} from "@/lib/permissions";

/**
 * What an admin can let a staff member do. This list mirrors STAFF_GRANTABLE_PERMISSIONS in the backend
 * (apps/backend/src/config/permissions.ts): the backend refuses any other key, so showing only these keeps the form
 * from offering something that would be rejected. No React in this file, so every rule can be tested directly.
 */
export type PermissionOption = {
  key: string;
  label: string;
  hint: string;
  /** Permissions this one cannot work without. Turning this on turns them on too. */
  needs: readonly string[];
};

export type PermissionGroup = { title: string; options: readonly PermissionOption[] };

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  {
    title: "Medicines and stock",
    options: [
      { key: INVENTORY_READ_PERMISSION, label: "View medicines and stock", hint: "See the medicine list and stock batches.", needs: [] },
      {
        key: INVENTORY_CREATE_PERMISSION,
        label: "Add medicines",
        hint: "Add new medicines to the catalog.",
        needs: [INVENTORY_READ_PERMISSION],
      },
      {
        key: INVENTORY_UPDATE_PERMISSION,
        label: "Edit medicines and change stock",
        hint: "Edit medicine details, locations and stock quantities.",
        needs: [INVENTORY_READ_PERMISSION],
      },
      {
        key: INVENTORY_DELETE_PERMISSION,
        label: "Delete medicines",
        hint: "Remove medicines from the catalog.",
        needs: [INVENTORY_READ_PERMISSION],
      },
    ],
  },
  {
    title: "Vendors",
    options: [{ key: VENDOR_READ_PERMISSION, label: "View vendors", hint: "See the vendor list and their bills.", needs: [] }],
  },
  {
    title: "Purchase bills",
    options: [
      { key: PURCHASE_READ_PERMISSION, label: "View purchase bills", hint: "Open scanned bills and their items.", needs: [] },
      {
        key: PURCHASE_CREATE_PERMISSION,
        label: "Scan bills",
        hint: "Upload a bill photo and retry reading it.",
        needs: [PURCHASE_READ_PERMISSION, INVENTORY_READ_PERMISSION, VENDOR_READ_PERMISSION],
      },
      {
        key: PURCHASE_UPDATE_PERMISSION,
        label: "Edit bill items",
        hint: "Correct the items read from a bill. Approving a bill stays with the admin.",
        needs: [PURCHASE_READ_PERMISSION, INVENTORY_READ_PERMISSION],
      },
    ],
  },
];

const OPTIONS: readonly PermissionOption[] = PERMISSION_GROUPS.flatMap((group) => group.options);
export const GRANTABLE_KEYS: readonly string[] = OPTIONS.map((option) => option.key);

/** The plain label for a permission key, or the key itself when it is not one an admin can give. */
export function permissionLabel(key: string): string {
  return OPTIONS.find((option) => option.key === key)?.label ?? key;
}

/** Only the keys an admin can give, without repeats, in the order they are listed on screen. */
export function onlyGrantable(keys: readonly string[]): string[] {
  const wanted = new Set(keys);
  return GRANTABLE_KEYS.filter((key) => wanted.has(key));
}

/** True when both lists hold the same permissions (order and repeats do not matter). */
export function samePermissions(a: readonly string[], b: readonly string[]): boolean {
  const left = onlyGrantable(a);
  const right = onlyGrantable(b);
  return left.length === right.length && left.every((key, index) => key === right[index]);
}

/** Turns `key` on together with everything it needs. `added` lists the extra ones, for a hint to the user. */
export function turnOn(selected: readonly string[], key: string): { next: string[]; added: string[] } {
  const next = new Set(selected);
  const added: string[] = [];
  const visit = (current: string) => {
    if (!next.has(current)) {
      next.add(current);
      if (current !== key) added.push(current);
    }
    for (const needed of OPTIONS.find((option) => option.key === current)?.needs ?? []) visit(needed);
  };
  visit(key);
  return { next: onlyGrantable([...next]), added };
}

/** Turns `key` off together with everything that cannot work without it. `removed` lists the extra ones. */
export function turnOff(selected: readonly string[], key: string): { next: string[]; removed: string[] } {
  const next = new Set(selected);
  next.delete(key);
  const removed: string[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const option of OPTIONS) {
      if (next.has(option.key) && option.needs.some((needed) => !next.has(needed))) {
        next.delete(option.key);
        removed.push(option.key);
        changed = true;
      }
    }
  }
  return { next: onlyGrantable([...next]), removed };
}
