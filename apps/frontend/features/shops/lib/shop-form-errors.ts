import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";

/** Error handling shared by the create and the edit shop forms. */

export type ShopFormField = "name" | "slug" | "address" | "adminName" | "adminEmail" | "adminPhone" | "adminPassword" | "logoFileId" | "isActive";

const FORM_FIELDS: readonly ShopFormField[] = ["name", "slug", "address", "adminName", "adminEmail", "adminPhone", "adminPassword", "logoFileId", "isActive"];

/** What to show after the backend refused to save the shop. */
export type ShopFormFailure = {
  /** Messages to put next to specific fields. */
  fieldErrors: Partial<Record<ShopFormField, string>>;
  /** A message for the top of the form (when no single field is to blame), or null. */
  formError: string | null;
  /** The uploaded logo can no longer be used: clear it so the user picks it again. */
  clearLogo: boolean;
  /** The user has to sign in again. */
  signIn: boolean;
  /** The shop does not exist any more (for example it was deleted in another tab). */
  gone: boolean;
};

const LOGO_UNUSABLE = "The logo could not be used. Please choose it again.";

/** Backend error code -> where the message goes. */
const CODE_RULES: Record<string, { field?: ShopFormField; message: string; clearLogo?: boolean }> = {
  ADMIN_ALREADY_ASSIGNED: { field: "adminEmail", message: "This person already manages another shop. Use a different email." },
  ADMIN_IS_SUPER_ADMIN: { field: "adminEmail", message: "This email belongs to a Super Administrator and cannot manage a shop." },
  EMAIL_ALREADY_EXISTS: { field: "adminEmail", message: "This email is already in use. Please try again or use another email." },
  SLUG_ALREADY_EXISTS: { field: "slug", message: "This slug is already taken. Choose another one or leave it empty." },
  INVALID_SLUG: { field: "slug", message: "Slug must contain letters or numbers." },
  SHOP_BLOCKED: { message: "This shop is blocked. Unblock it before editing." },
  LOGO_ALREADY_IN_USE: { message: LOGO_UNUSABLE, clearLogo: true },
  INVALID_LOGO_FOLDER: { message: LOGO_UNUSABLE, clearLogo: true },
  INVALID_FILE_ID: { message: LOGO_UNUSABLE, clearLogo: true },
  FILE_NOT_FOUND: { message: LOGO_UNUSABLE, clearLogo: true },
};

/** Turns whatever went wrong while saving into messages for the right places. */
export function mapShopFormError(error: unknown, options: { goneMessage?: string; forbiddenMessage?: string } = {}): ShopFormFailure {
  const failure: ShopFormFailure = { fieldErrors: {}, formError: null, clearLogo: false, signIn: false, gone: false };

  if (!(error instanceof ApiError)) {
    failure.formError = getErrorFriendlyMessage(error);
    return failure;
  }

  if (error.status === 401) {
    failure.formError = "Your session expired. Please sign in again.";
    failure.signIn = true;
    return failure;
  }
  if (error.status === 403) {
    failure.formError = options.forbiddenMessage ?? "You don't have permission to do this.";
    return failure;
  }
  if (error.code === "SHOP_NOT_FOUND") {
    failure.formError = options.goneMessage ?? "This shop no longer exists.";
    failure.gone = true;
    return failure;
  }

  if (error.code === "VALIDATION_ERROR" && Array.isArray(error.details)) {
    for (const item of error.details as { field?: unknown; message?: unknown }[]) {
      const field = FORM_FIELDS.find((name) => name === item?.field);
      if (field && typeof item.message === "string" && !failure.fieldErrors[field]) failure.fieldErrors[field] = item.message;
    }
    if (Object.keys(failure.fieldErrors).length === 0) failure.formError = error.message || "Please check the form and try again.";
    return failure;
  }

  const rule = error.code ? CODE_RULES[error.code] : undefined;
  if (rule) {
    if (rule.field) failure.fieldErrors[rule.field] = rule.message;
    else failure.formError = rule.message;
    failure.clearLogo = Boolean(rule.clearLogo);
    return failure;
  }

  failure.formError = getErrorFriendlyMessage(error);
  return failure;
}
