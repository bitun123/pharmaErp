import {
  createVendorSchema,
  updateVendorSchema,
  type CreateVendorInput,
  type UpdateVendorInput,
  type Vendor,
} from "@repo/contracts";
import { blankAsUndefined, formResolver, mapFormError, validateWithSchema } from "@/lib/form-shared";

/** Everything the add / edit vendor form holds. Text boxes are always strings (possibly empty). */
export type VendorFormValues = {
  name: string;
  /** Optional. */
  gstin: string;
  /** Optional. */
  phone: string;
  /** Optional. */
  address: string;
};

export const VENDOR_FORM_DEFAULTS: VendorFormValues = { name: "", gstin: "", phone: "", address: "" };

/** Hardest limits straight from the shared schema, used for maxLength. */
export const VENDOR_LIMITS = { name: 120, gstin: 20, phone: 40, address: 300 } as const;

const FORM_FIELDS = ["name", "gstin", "phone", "address"] as const;

export const vendorToFormValues = (vendor: Vendor): VendorFormValues => ({
  name: vendor.name,
  gstin: vendor.gstin ?? "",
  phone: vendor.phone ?? "",
  address: vendor.address ?? "",
});

const createRaw = (values: VendorFormValues) => ({
  name: values.name,
  gstin: blankAsUndefined(values.gstin),
  phone: blankAsUndefined(values.phone),
  address: blankAsUndefined(values.address),
});

/** What the form needs to know while validating: the values it started from when editing, or nothing when adding. */
export type VendorFormContext = { saved: VendorFormValues | null };

/**
 * Validation with the same rules as the backend (the shared createVendorSchema). When editing, an unchanged phone is
 * not checked: an older vendor saved with a phone in another format must still be editable. A phone the user
 * changes follows the same rule as a new vendor (7 to 15 digits, spaces and dashes removed).
 */
export const vendorResolver = formResolver<VendorFormValues, VendorFormContext>(async (values, context) => {
  const errors = await validateWithSchema(createVendorSchema, createRaw(values));
  if (context?.saved && values.phone.trim() === context.saved.phone.trim()) delete errors.phone;
  return errors;
});

/** The exact request body for adding. Call it only for values that already passed validation. */
export const toCreateVendorInput = (values: VendorFormValues): CreateVendorInput => createVendorSchema.parse(createRaw(values));

/**
 * The request body for editing: only what the user changed (an untouched legacy phone is never re-sent), or null when
 * nothing changed and no request is needed. A changed phone is cleaned like a new vendor's; a blank one clears it.
 * Call it only for values that already passed validation.
 */
export function toUpdateVendorInput(values: VendorFormValues, original: VendorFormValues): UpdateVendorInput | null {
  const changed: Record<string, string> = {};
  if (values.name.trim() !== original.name.trim()) changed.name = values.name;
  if (values.gstin.trim().toUpperCase() !== original.gstin.trim().toUpperCase()) changed.gstin = values.gstin;
  if (values.phone.trim() !== original.phone.trim()) {
    changed.phone = values.phone.trim() === "" ? "" : (createVendorSchema.shape.phone.parse(values.phone) ?? "");
  }
  if (values.address.trim() !== original.address.trim()) changed.address = values.address;

  return Object.keys(changed).length === 0 ? null : updateVendorSchema.parse(changed);
}

/** Turns whatever went wrong while saving into messages for the right fields. Never throws. */
export const mapVendorError = (error: unknown) =>
  mapFormError(error, FORM_FIELDS, {
    goneCodes: ["VENDOR_NOT_FOUND"],
    codeFields: { VENDOR_ALREADY_EXISTS: { field: "name" }, INVALID_VENDOR_NAME: { field: "name" } },
  });
