import {
  deleteMedicineSchema,
  upsertMedicineLocationSchema,
  type DeleteMedicineInput,
  type Medicine,
  type UpsertMedicineLocationInput,
} from "@repo/contracts";
import { formResolver, mapFormError, validateWithSchema } from "@/lib/form-shared";

const GONE = { goneCodes: ["MEDICINE_NOT_FOUND"] } as const;

/** The two small medicine forms: rack / shelf location and the reason for removing a medicine. */

/* -------------------------------- Location -------------------------------- */

export type LocationFormValues = { rack: string; shelf: string; binOrBox: string };

export const LOCATION_FORM_DEFAULTS: LocationFormValues = { rack: "", shelf: "", binOrBox: "" };
export const LOCATION_LIMIT = 50;

export const locationToFormValues = (medicine: Medicine): LocationFormValues => ({
  rack: medicine.location?.rack ?? "",
  shelf: medicine.location?.shelf ?? "",
  binOrBox: medicine.location?.binOrBox ?? "",
});

/** Same rules as the backend. Leaving all three empty is allowed: it clears the location (the schema turns "" into null). */
export const locationResolver = formResolver<LocationFormValues>((values) => validateWithSchema(upsertMedicineLocationSchema, values));

export const toLocationInput = (values: LocationFormValues): UpsertMedicineLocationInput => upsertMedicineLocationSchema.parse(values);

export const mapLocationError = (error: unknown) => mapFormError(error, ["rack", "shelf", "binOrBox"] as const, GONE);

/* ---------------------------------- Remove --------------------------------- */

export type DeleteFormValues = { reason: string };

export const DELETE_FORM_DEFAULTS: DeleteFormValues = { reason: "" };

/** Same rules as the backend: a reason is required (a minimum length applies; see REASON_MIN_LENGTH in the contracts). */
export const deleteResolver = formResolver<DeleteFormValues>((values) => validateWithSchema(deleteMedicineSchema, values));

export const toDeleteInput = (values: DeleteFormValues): DeleteMedicineInput => deleteMedicineSchema.parse(values);

export const mapDeleteError = (error: unknown) => mapFormError(error, ["reason"] as const, GONE);
