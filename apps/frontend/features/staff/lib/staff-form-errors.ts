import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";

/** Error handling shared by the add and the edit staff forms. */

export type StaffFormField = "name" | "email" | "phone" | "title";

/** Backend field name -> form field (the backend calls the phone "phone"). */
const FORM_FIELDS: readonly StaffFormField[] = ["name", "email", "phone", "title"];

/** What to show after the backend refused to save a staff member. */
export type StaffFormFailure = {
  /** Messages to put next to specific fields. */
  fieldErrors: Partial<Record<StaffFormField, string>>;
  /** A message for the top of the form (when no single field is to blame), or null. */
  formError: string | null;
  /** The user has to sign in again. */
  signIn: boolean;
  /** The staff member does not exist any more (for example removed in another tab). */
  gone: boolean;
};

/** Turns whatever went wrong while saving into messages for the right places. */
export function mapStaffFormError(error: unknown, options: { goneMessage?: string; forbiddenMessage?: string } = {}): StaffFormFailure {
  const failure: StaffFormFailure = { fieldErrors: {}, formError: null, signIn: false, gone: false };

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
  if (error.code === "STAFF_NOT_FOUND") {
    failure.formError = options.goneMessage ?? "This staff member no longer exists.";
    failure.gone = true;
    return failure;
  }
  if (error.code === "EMAIL_ALREADY_EXISTS") {
    failure.fieldErrors.email = "An account with this email already exists. Use a different email.";
    return failure;
  }
  if (error.code === "PERMISSION_NOT_GRANTABLE") {
    failure.formError = "Those permissions can't be given to staff.";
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

  failure.formError = getErrorFriendlyMessage(error);
  return failure;
}
