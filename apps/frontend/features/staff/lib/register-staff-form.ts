import { createStaffSchema, zodResolver, type CreateStaffInput, type Staff, type StaffResponse } from "@repo/contracts";
import { onlyGrantable } from "./staff-permissions";
import { mapStaffFormError, type StaffFormFailure } from "./staff-form-errors";

/** Everything the "Add staff member" form holds. Text boxes are always strings (possibly empty). */
export type RegisterStaffFormValues = {
  name: string;
  email: string;
  /** Optional. */
  phone: string;
  /** Optional, for example "Pharmacist". */
  title: string;
  /** What the staff member may do (keys the backend allows admins to give). Empty by default. */
  permissions: string[];
};

export const REGISTER_STAFF_DEFAULTS: RegisterStaffFormValues = { name: "", email: "", phone: "", title: "", permissions: [] };

/** Hardest limits straight from the shared schema, used for maxLength. */
export const STAFF_LIMITS = { name: 100, email: 254, phone: 40, title: 100 } as const;

type FieldErrors = Record<string, { type: string; message: string }>;

/** True when the user has typed anything (used to ask before throwing the form away). */
export const isRegisterStaffFormFilled = (values: RegisterStaffFormValues): boolean =>
  [values.name, values.email, values.phone, values.title].some((value) => value.trim() !== "") || values.permissions.length > 0;

/** An empty text box means "not provided". Everything else is passed through as typed. */
const emptyTextAsUndefined = (values: RegisterStaffFormValues) => ({
  ...Object.fromEntries(
    (["name", "email", "phone", "title"] as const).map((key) => [key, values[key].trim() === "" ? undefined : values[key]]),
  ),
  permissions: onlyGrantable(values.permissions),
});

/**
 * Validation with the same rules as the backend (the shared createStaffSchema). An empty phone or title
 * is fine, while an empty name or email gets the schema's "... is required" message.
 */
export async function validateRegisterStaff(values: RegisterStaffFormValues): Promise<FieldErrors> {
  const result = await zodResolver(createStaffSchema)(emptyTextAsUndefined(values));
  return { ...result.errors };
}

/** The resolver react-hook-form uses for this form. */
export const registerStaffResolver = async (values: RegisterStaffFormValues) => {
  const errors = await validateRegisterStaff(values);
  return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} };
};

/**
 * The exact request body for POST /api/staff. It goes through the same shared schema as the validation, so what is
 * sent is trimmed, lowercased where needed and free of empty strings. Permissions are limited to the keys the
 * backend lets an admin give. Call it only for values that already passed validation.
 */
export const toCreateStaffInput = (values: RegisterStaffFormValues): CreateStaffInput =>
  createStaffSchema.parse(emptyTextAsUndefined(values));

export type CreateStaffFailure = StaffFormFailure;

/** Turns whatever went wrong while adding into messages for the right places. */
export const mapCreateStaffError = (error: unknown): CreateStaffFailure =>
  mapStaffFormError(error, { forbiddenMessage: "You don't have permission to add staff." });

export type RegisterStaffResult = { ok: true; response: StaffResponse } | { ok: false; failure: CreateStaffFailure };

/** Builds the request from the validated form and sends it with `create` (the real API call). Never throws. */
export async function registerStaff(
  values: RegisterStaffFormValues,
  create: (input: CreateStaffInput) => Promise<StaffResponse>,
): Promise<RegisterStaffResult> {
  try {
    return { ok: true, response: await create(toCreateStaffInput(values)) };
  } catch (error) {
    return { ok: false, failure: mapCreateStaffError(error) };
  }
}

/** The success message: what happens next for the new staff member. The setup link itself is never shown. */
export function addedMessage(staff: Pick<Staff, "name" | "email">): { title: string; description: string } {
  return { title: `${staff.name} added`, description: `We emailed ${staff.email} a link to set their password.` };
}
