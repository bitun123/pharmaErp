import {
  createMedicineSchema,
  updateMedicineSchema,
  type CreateMedicineInput,
  type Medicine,
  type MedicineCategory,
  type UpdateMedicineInput,
} from "@repo/contracts";
import { blankAsUndefined, formResolver, mapFormError, validateWithSchema } from "@/lib/form-shared";

/** Everything the add / edit medicine form holds. Text boxes are always strings (possibly empty). */
export type MedicineFormValues = {
  name: string;
  /** Optional. */
  strength: string;
  /** Optional. */
  manufacturer: string;
  category: MedicineCategory;
  packSize: string;
  /** Optional. */
  mrp: string;
  /** Optional. */
  barcode: string;
  allowLoose: boolean;
};

export const MEDICINE_FORM_DEFAULTS: MedicineFormValues = {
  name: "",
  strength: "",
  manufacturer: "",
  category: "TABLET",
  packSize: "10",
  mrp: "",
  barcode: "",
  allowLoose: false,
};

/** Hardest limits straight from the shared schema, used for maxLength. */
export const MEDICINE_LIMITS = { name: 150, strength: 60, manufacturer: 120, barcode: 50 } as const;

const FORM_FIELDS = ["name", "strength", "manufacturer", "category", "packSize", "mrp", "barcode"] as const;

/** Loose selling is allowed only for tablets and capsules (the backend enforces the same rule). */
export const canSellLoose = (category: MedicineCategory): boolean => category === "TABLET" || category === "CAPSULE";

/** The form values for an existing medicine. */
export const medicineToFormValues = (medicine: Medicine): MedicineFormValues => ({
  name: medicine.name,
  strength: medicine.strength ?? "",
  manufacturer: medicine.manufacturer ?? "",
  category: medicine.category,
  packSize: String(medicine.packSize),
  mrp: medicine.mrp !== null && medicine.mrp !== undefined ? String(medicine.mrp) : "",
  barcode: medicine.barcode ?? "",
  allowLoose: medicine.allowLoose,
});

const normalizedAllowLoose = (values: MedicineFormValues) => canSellLoose(values.category) && values.allowLoose;

/** Body for adding: an empty optional box means "not provided". A blank pack size stays blank so it is rejected, not defaulted. */
const createRaw = (values: MedicineFormValues) => ({
  name: values.name,
  strength: blankAsUndefined(values.strength),
  manufacturer: blankAsUndefined(values.manufacturer),
  category: values.category,
  packSize: values.packSize.trim(),
  mrp: blankAsUndefined(values.mrp)?.trim(),
  barcode: blankAsUndefined(values.barcode),
  allowLoose: normalizedAllowLoose(values),
});

/** Body for editing: an empty optional box means "clear it" (the shared schema turns "" into null). */
const updateRaw = (values: MedicineFormValues) => ({
  name: values.name,
  strength: values.strength,
  manufacturer: values.manufacturer,
  category: values.category,
  packSize: values.packSize.trim(),
  mrp: values.mrp.trim(),
  barcode: values.barcode,
  allowLoose: normalizedAllowLoose(values),
});

/**
 * Validation with the same rules as the backend (the shared createMedicineSchema). The rules for the fields are the
 * same when editing, so one resolver serves both. A blank name or pack size gets the schema's own message.
 */
export const medicineResolver = formResolver<MedicineFormValues>((values) => validateWithSchema(createMedicineSchema, createRaw(values)));

/** The exact request body for adding. Call it only for values that already passed validation. */
export const toCreateMedicineInput = (values: MedicineFormValues): CreateMedicineInput => createMedicineSchema.parse(createRaw(values));

/** The exact request body for editing. Call it only for values that already passed validation. */
export const toUpdateMedicineInput = (values: MedicineFormValues): UpdateMedicineInput => updateMedicineSchema.parse(updateRaw(values));

export const mapMedicineError = (error: unknown) =>
  mapFormError(error, FORM_FIELDS, {
    goneCodes: ["MEDICINE_NOT_FOUND"],
    codeFields: { BARCODE_ALREADY_EXISTS: { field: "barcode", message: "This barcode is already used by another medicine." } },
  });
