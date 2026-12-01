import { createShopSchema, zodResolver, type CreateShopInput, type CreateShopResponse } from "@repo/contracts";
import { mapShopFormError, type ShopFormFailure, type ShopFormField } from "./shop-form-errors";

// Folder on the backend (ImageKit) where shop logos are stored.
export const SHOP_LOGO_FOLDER = "shops/logos";

/** Everything the "Register New Shop" form holds. Text boxes are always strings (possibly empty). */
export type RegisterShopFormValues = {
  name: string;
  slug: string;
  address: string;
  adminName: string;
  adminEmail: string;
  /** Optional. Saved as the contact number of the shop (the admin's phone). */
  adminPhone: string;
  adminPassword: string;
  isActive: boolean;
  /** Id returned by the upload API once the picked logo is uploaded. Empty when there is no logo. */
  logoFileId: string;
};

export const REGISTER_SHOP_DEFAULTS: RegisterShopFormValues = {
  name: "",
  slug: "",
  address: "",
  adminName: "",
  adminEmail: "",
  adminPhone: "",
  adminPassword: "",
  isActive: true,
  logoFileId: "",
};

/** Hardest limits straight from the shared schema, used for character counters and maxLength. */
export const REGISTER_SHOP_LIMITS = { name: 100, slug: 60, address: 300, adminName: 100, phone: 40, password: 128 } as const;

type FieldErrors = Record<string, { type: string; message: string }>;

/** True when the user has typed or chosen anything (used to ask before throwing the form away). */
export function isRegisterShopFormFilled(values: RegisterShopFormValues): boolean {
  return (
    values.name.trim() !== "" ||
    values.slug.trim() !== "" ||
    values.address.trim() !== "" ||
    values.adminName.trim() !== "" ||
    values.adminEmail.trim() !== "" ||
    values.adminPhone.trim() !== "" ||
    values.adminPassword !== "" ||
    values.logoFileId !== "" ||
    values.isActive !== REGISTER_SHOP_DEFAULTS.isActive
  );
}

/** An empty text box means "not provided". Everything else is passed through as typed. */
function emptyTextAsUndefined(values: RegisterShopFormValues) {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, typeof value === "string" && value.trim() === "" ? undefined : value]),
  );
}

/**
 * Validation with the same rules as the backend (the shared createShopSchema).
 * An empty text box means "not provided", so an empty slug or password is fine,
 * while an empty name or email gets the schema's "... is required" message.
 */
export async function validateRegisterShop(values: RegisterShopFormValues) {
  const result = await zodResolver(createShopSchema)(emptyTextAsUndefined(values));
  const errors: FieldErrors = { ...result.errors };

  return errors;
}

/** The resolver react-hook-form uses for this form. */
export const registerShopResolver = async (values: RegisterShopFormValues) => {
  const errors = await validateRegisterShop(values);
  return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} };
};

/**
 * The exact request body for POST /api/shop. It goes through the same shared schema as the
 * validation, so what is sent is trimmed, lowercased where needed, and free of empty strings.
 * Call it only for values that already passed validation.
 */
export function toCreateShopInput(values: RegisterShopFormValues): CreateShopInput {
  return createShopSchema.parse(emptyTextAsUndefined(values));
}

export type RegisterShopField = ShopFormField;
export type CreateShopFailure = ShopFormFailure;

/** Turns whatever went wrong while registering into messages for the right places. */
export const mapCreateShopError = (error: unknown): CreateShopFailure =>
  mapShopFormError(error, { forbiddenMessage: "You don't have permission to register shops." });

/** The outcome of one attempt to register a shop. It never throws: failures come back as messages to show. */
export type RegisterShopResult =
  | { ok: true; response: CreateShopResponse }
  | { ok: false; failure: CreateShopFailure };

/** Builds the request from the validated form and sends it with `create` (the real API call in the app). */
export async function registerShop(
  values: RegisterShopFormValues,
  create: (input: CreateShopInput) => Promise<CreateShopResponse>,
): Promise<RegisterShopResult> {
  try {
    return { ok: true, response: await create(toCreateShopInput(values)) };
  } catch (error) {
    return { ok: false, failure: mapCreateShopError(error) };
  }
}

/** The success message: what happens next for the admin. The setup link itself is never shown. */
export function registeredMessage(response: CreateShopResponse): { title: string; description: string } {
  const { name, adminCredentials } = response.data;
  const email = adminCredentials?.email ?? "The admin";
  return {
    title: `${name} registered`,
    description: adminCredentials?.setupUrl
      ? `We emailed ${email} a link to set their password.`
      : `${email} can sign in right away.`,
  };
}
