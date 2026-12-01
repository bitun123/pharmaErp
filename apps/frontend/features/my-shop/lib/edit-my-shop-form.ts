import { updateMyShopSchema, zodResolver, type ShopResponse, type Shop, type UpdateMyShopInput } from "@repo/contracts";
import { mapShopFormError, type ShopFormFailure } from "@/features/shops/lib/shop-form-errors";

/**
 * Rules for the "Edit my shop" form, with no React in them so every case can be tested directly.
 * The form starts with the shop's current values and sends only what the user changed.
 * A shop admin can change the name, address and logo (the shared updateMyShopSchema says the same as the backend).
 */

export type EditMyShopFormValues = {
  name: string;
  address: string;
  /** File id of the logo. Empty means no logo. A new upload replaces it, and emptying it removes the logo. */
  logoFileId: string;
};

export const MY_SHOP_LIMITS = { name: 100, address: 300 } as const;

/** The form's starting values, taken from the shop as the server knows it. */
export function editValuesFromShop(shop: Shop): EditMyShopFormValues {
  return { name: shop.name, address: shop.address ?? "", logoFileId: shop.logoFileId ?? "" };
}

const text = (value: string) => value.trim();

/** The fields that differ from `initial`, as raw values (not yet validated). Never throws. */
function diffEdit(initial: EditMyShopFormValues, current: EditMyShopFormValues): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  if (text(current.name) !== text(initial.name)) changes.name = text(current.name);
  if (text(current.address) !== text(initial.address)) changes.address = text(current.address) || null;
  if (current.logoFileId !== initial.logoFileId) changes.logoFileId = current.logoFileId || null;
  return changes;
}

/** True when the form differs from the shop. Never throws, so it is safe to use while the user types. */
export const hasMyShopChanges = (initial: EditMyShopFormValues, current: EditMyShopFormValues) =>
  Object.keys(diffEdit(initial, current)).length > 0;

/** The request body for PATCH /api/my-shop: only what changed, or null when nothing did. Call it for validated values. */
export function toUpdateMyShopInput(initial: EditMyShopFormValues, current: EditMyShopFormValues): UpdateMyShopInput | null {
  const changes = diffEdit(initial, current);
  return Object.keys(changes).length === 0 ? null : updateMyShopSchema.parse(changes);
}

type FieldErrors = Record<string, { type: string; message: string }>;

/** Same rules as the backend, plus one the schema cannot express for an edit: the name can change but never be emptied. */
export async function validateMyShop(current: EditMyShopFormValues): Promise<FieldErrors> {
  const errors: FieldErrors = {};
  if (text(current.name) === "") errors.name = { type: "required", message: "Shop name is required." };

  const result = await zodResolver(updateMyShopSchema)({
    name: text(current.name) || undefined,
    address: text(current.address) || null,
    logoFileId: current.logoFileId || null,
  });
  for (const [field, error] of Object.entries(result.errors)) {
    if (!errors[field]) errors[field] = error;
  }
  return errors;
}

/** The resolver react-hook-form uses for the form. */
export const editMyShopResolver = async (values: EditMyShopFormValues) => {
  const errors = await validateMyShop(values);
  return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} };
};

/** Turns whatever went wrong while saving into messages for the right places. */
export const mapUpdateMyShopError = (error: unknown): ShopFormFailure =>
  mapShopFormError(error, {
    goneMessage: "Your shop was not found. It may have been removed.",
    forbiddenMessage: "You can't edit this shop right now. Your access may have changed. Try signing in again.",
  });

export type EditMyShopResult =
  | { ok: true; response: ShopResponse }
  | { ok: false; failure: ShopFormFailure }
  | { ok: "unchanged" };

/** Saves the changes with `update` (the real API call in the app). Never throws: failures come back as messages. */
export async function editMyShop(
  initial: EditMyShopFormValues,
  current: EditMyShopFormValues,
  update: (input: UpdateMyShopInput) => Promise<ShopResponse>,
): Promise<EditMyShopResult> {
  try {
    const input = toUpdateMyShopInput(initial, current);
    if (!input) return { ok: "unchanged" };
    return { ok: true, response: await update(input) };
  } catch (error) {
    return { ok: false, failure: mapUpdateMyShopError(error) };
  }
}
