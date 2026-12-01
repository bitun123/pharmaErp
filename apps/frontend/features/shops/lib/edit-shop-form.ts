import { updateShopSchema, zodResolver, type UpdateShopInput, type ShopResponse, type Shop } from "@repo/contracts";
import { mapShopFormError, type ShopFormFailure } from "./shop-form-errors";

/**
 * Rules for the "Edit shop" form, with no React in them so every case can be tested directly.
 * The form starts with the shop's current values and sends only what the user changed.
 */

/** What the edit form holds. The administrator is shown read-only and is not part of the form. */
export type EditShopFormValues = {
  name: string;
  slug: string;
  address: string;
  /** File id of the logo. Empty means no logo. A new upload replaces it, and emptying it removes the logo. */
  logoFileId: string;
  /** The admin's phone, shown as the shop's contact number. Empty clears it. */
  adminPhone: string;
};

/** The form's starting values, taken from the shop as the server knows it. */
export function editValuesFromShop(shop: Shop): EditShopFormValues {
  return {
    name: shop.name,
    slug: shop.slug,
    address: shop.address ?? "",
    logoFileId: shop.logoFileId ?? "",
    adminPhone: shop.admin?.phoneNumber ?? "",
  };
}

const text = (value: string) => value.trim();

/**
 * The phone as the backend would store it (separators removed), using the shared schema so the rule
 * lives in one place. Invalid text is returned as typed (it is reported by the validation).
 */
const phoneKey = (value: string) => {
  const parsed = updateShopSchema.shape.adminPhone.safeParse(value);
  return parsed.success ? (parsed.data ?? "") : text(value);
};

/**
 * The fields that differ from `initial`, as raw values (not yet validated). An emptied address or logo
 * becomes `null`, which tells the backend to clear it. Safe to call on every keystroke: it never throws.
 */
function diffEdit(initial: EditShopFormValues, current: EditShopFormValues): Record<string, unknown> {
  const changes: Record<string, unknown> = {};

  if (text(current.name) !== text(initial.name)) changes.name = text(current.name);
  if (text(current.slug).toLowerCase() !== text(initial.slug).toLowerCase()) changes.slug = text(current.slug);
  if (text(current.address) !== text(initial.address)) changes.address = text(current.address) || null;
  if (current.logoFileId !== initial.logoFileId) changes.logoFileId = current.logoFileId || null;
  if (phoneKey(current.adminPhone) !== phoneKey(initial.adminPhone)) changes.adminPhone = text(current.adminPhone) || null;

  return changes;
}

/** True when the form differs from the shop. Never throws, so it is safe to use while the user types. */
export const hasEditChanges = (initial: EditShopFormValues, current: EditShopFormValues) =>
  Object.keys(diffEdit(initial, current)).length > 0;

/**
 * The request body for PATCH /api/shop/:id: only the fields that changed, or null when nothing did.
 * It goes through the shared updateShopSchema, so it is trimmed and lowercased where needed.
 * Call it only for values that already passed validation (it throws on invalid values).
 */
export function toUpdateShopInput(initial: EditShopFormValues, current: EditShopFormValues): UpdateShopInput | null {
  const changes = diffEdit(initial, current);
  return Object.keys(changes).length === 0 ? null : updateShopSchema.parse(changes);
}

type FieldErrors = Record<string, { type: string; message: string }>;

/**
 * Validation with the same rules as the backend (the shared updateShopSchema), plus two the schema
 * cannot express for an edit: the name and the slug can be changed but never emptied.
 */
export async function validateEditShop(current: EditShopFormValues): Promise<FieldErrors> {
  const errors: FieldErrors = {};

  if (text(current.name) === "") errors.name = { type: "required", message: "Shop name is required." };
  if (text(current.slug) === "") errors.slug = { type: "required", message: "Slug is required." };

  const result = await zodResolver(updateShopSchema)({
    name: text(current.name) || undefined,
    slug: text(current.slug) || undefined,
    address: text(current.address) || null,
    logoFileId: current.logoFileId || null,
    adminPhone: text(current.adminPhone) || null,
  });
  for (const [field, error] of Object.entries(result.errors)) {
    if (!errors[field]) errors[field] = error;
  }
  return errors;
}

/** The resolver react-hook-form uses for the edit form. */
export const editShopResolver = async (values: EditShopFormValues) => {
  const errors = await validateEditShop(values);
  return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} };
};

/** Turns whatever went wrong while saving into messages for the right places. */
export const mapUpdateShopError = (error: unknown): ShopFormFailure =>
  mapShopFormError(error, {
    goneMessage: "This shop no longer exists. It may have been deleted.",
    forbiddenMessage: "You don't have permission to edit shops.",
  });

export type EditShopResult =
  | { ok: true; response: ShopResponse }
  | { ok: false; failure: ShopFormFailure }
  | { ok: "unchanged" };

/** Saves the changes with `update` (the real API call in the app). Never throws: failures come back as messages. */
export async function editShop(
  initial: EditShopFormValues,
  current: EditShopFormValues,
  update: (input: UpdateShopInput) => Promise<ShopResponse>,
): Promise<EditShopResult> {
  try {
    const input = toUpdateShopInput(initial, current);
    if (!input) return { ok: "unchanged" };
    return { ok: true, response: await update(input) };
  } catch (error) {
    return { ok: false, failure: mapUpdateShopError(error) };
  }
}
