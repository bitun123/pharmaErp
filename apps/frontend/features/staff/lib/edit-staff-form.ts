import { updateStaffSchema, zodResolver, type Staff, type StaffResponse, type UpdateStaffInput } from "@repo/contracts";
import { onlyGrantable, samePermissions } from "./staff-permissions";
import { mapStaffFormError, type StaffFormFailure } from "./staff-form-errors";

/**
 * Rules for the "Edit staff member" form, with no React in them so every case can be tested directly.
 * The form starts with the staff member's current values and sends only what the user changed.
 * The email cannot be changed. Permissions are sent as the full new set, only when they changed.
 */

export type EditStaffFormValues = { name: string; phone: string; title: string; permissions: string[] };

/** The form's starting values, taken from the staff member as the server knows them. */
export const editValuesFromStaff = (staff: Staff): EditStaffFormValues => ({
  name: staff.name,
  phone: staff.phoneNumber ?? "",
  title: staff.title ?? "",
  permissions: onlyGrantable(staff.permissions),
});

const text = (value: string) => value.trim();

/**
 * The phone as the backend would store it (separators removed), using the shared schema so the rule lives in one
 * place. Invalid text is returned as typed (the validation reports it).
 */
const phoneKey = (value: string) => {
  const parsed = updateStaffSchema.shape.phone.safeParse(value);
  return parsed.success ? (parsed.data ?? "") : text(value);
};

/** The fields that differ from `initial`, as raw values (not yet validated). Never throws. */
function diffEdit(initial: EditStaffFormValues, current: EditStaffFormValues): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  if (text(current.name) !== text(initial.name)) changes.name = text(current.name);
  if (phoneKey(current.phone) !== phoneKey(initial.phone)) changes.phone = text(current.phone) || null;
  if (text(current.title) !== text(initial.title)) changes.title = text(current.title) || null;
  if (!samePermissions(current.permissions, initial.permissions)) changes.permissions = onlyGrantable(current.permissions);
  return changes;
}

/** True when the form differs from the staff member. Never throws, so it is safe to use while the user types. */
export const hasStaffChanges = (initial: EditStaffFormValues, current: EditStaffFormValues) =>
  Object.keys(diffEdit(initial, current)).length > 0;

/** The request body for PATCH /api/staff/:id: only what changed, or null when nothing did. Call it for validated values. */
export function toUpdateStaffInput(initial: EditStaffFormValues, current: EditStaffFormValues): UpdateStaffInput | null {
  const changes = diffEdit(initial, current);
  return Object.keys(changes).length === 0 ? null : updateStaffSchema.parse(changes);
}

type FieldErrors = Record<string, { type: string; message: string }>;

/** Same rules as the backend, plus one the schema cannot express for an edit: the name can change but never be emptied. */
export async function validateEditStaff(current: EditStaffFormValues): Promise<FieldErrors> {
  const errors: FieldErrors = {};
  if (text(current.name) === "") errors.name = { type: "required", message: "Staff name is required." };

  const result = await zodResolver(updateStaffSchema)({
    name: text(current.name) || undefined,
    phone: text(current.phone) || null,
    title: text(current.title) || null,
  });
  for (const [field, error] of Object.entries(result.errors)) {
    if (!errors[field]) errors[field] = error;
  }
  return errors;
}

/** The resolver react-hook-form uses for the edit form. */
export const editStaffResolver = async (values: EditStaffFormValues) => {
  const errors = await validateEditStaff(values);
  return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} };
};

/** Turns whatever went wrong while saving into messages for the right places. */
export const mapUpdateStaffError = (error: unknown): StaffFormFailure =>
  mapStaffFormError(error, {
    goneMessage: "This staff member no longer exists. They may have been removed.",
    forbiddenMessage: "You don't have permission to edit staff.",
  });

export type EditStaffResult =
  | { ok: true; response: StaffResponse }
  | { ok: false; failure: StaffFormFailure }
  | { ok: "unchanged" };

/** Saves the changes with `update` (the real API call). Never throws: failures come back as messages. */
export async function editStaff(
  initial: EditStaffFormValues,
  current: EditStaffFormValues,
  update: (input: UpdateStaffInput) => Promise<StaffResponse>,
): Promise<EditStaffResult> {
  try {
    const input = toUpdateStaffInput(initial, current);
    if (!input) return { ok: "unchanged" };
    return { ok: true, response: await update(input) };
  } catch (error) {
    return { ok: false, failure: mapUpdateStaffError(error) };
  }
}
