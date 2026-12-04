import { scanBillSchema } from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";
import { validateImageFile } from "@/lib/image-file";
import { blankAsUndefined, formResolver, mapFormError, validateWithSchema, type FieldErrors } from "@/lib/form-shared";

/** Everything the "Scan Distributor Bill" form holds. */
export type ScanBillFormValues = {
  file: File | null;
  /** "" = let the backend detect the vendor from the bill. */
  vendorId: string;
  /** Optional. */
  note: string;
};

export const SCAN_BILL_DEFAULTS: ScanBillFormValues = { file: null, vendorId: "", note: "" };

/** Hardest limit straight from the shared schema, used for maxLength. */
export const SCAN_NOTE_LIMIT = 500;

const custom = (message: string) => ({ type: "custom", message });

const noteAndVendor = (values: ScanBillFormValues) => ({ vendorId: blankAsUndefined(values.vendorId), note: values.note });

/**
 * The file follows the same rules as the backend upload (JPEG, PNG, WEBP or GIF, up to 5 MB, see lib/image-file.ts),
 * so a wrong file is refused before anything is uploaded. Vendor and note use the shared scanBillSchema.
 */
async function validateScanBill(values: ScanBillFormValues): Promise<FieldErrors> {
  const errors = await validateWithSchema(scanBillSchema, noteAndVendor(values));
  if (!values.file) errors.file = custom("Choose a bill image.");
  else {
    const problem = validateImageFile(values.file);
    if (problem) errors.file = custom(problem);
  }
  return errors;
}

export const scanBillResolver = formResolver<ScanBillFormValues>(validateScanBill);

/** The exact payload for the upload. Call it only for values that already passed validation. */
export function toScanBillPayload(values: ScanBillFormValues): { file: File; vendorId?: string; note?: string } {
  if (!values.file) throw new Error("A bill image is required.");
  const { vendorId, note } = scanBillSchema.parse(noteAndVendor(values));
  return { file: values.file, vendorId, note };
}

/** Backend refusals that belong to the vendor box or to the file. */
const VENDOR_CODES = new Set(["VENDOR_NOT_FOUND", "VENDOR_INACTIVE"]);
const FILE_CODES = new Set([
  "FILE_TOO_LARGE",
  "INVALID_FILE_TYPE",
  "INVALID_FILE_CONTENT",
  "EMPTY_FILE",
  "NO_FILE_PROVIDED",
  "BILL_IMAGE_REQUIRED",
  "UNEXPECTED_FIELD",
]);

/** Turns whatever went wrong while uploading into messages for the right fields. The global toast shows the message too. */
export function mapScanBillError(error: unknown) {
  const failure = mapFormError(error, ["vendorId", "note"] as const);
  const fieldErrors: Partial<Record<"file" | "vendorId" | "note", string>> = { ...failure.fieldErrors };
  if (error instanceof ApiError && error.code) {
    if (VENDOR_CODES.has(error.code)) fieldErrors.vendorId = error.message;
    if (FILE_CODES.has(error.code)) fieldErrors.file = getErrorFriendlyMessage(error);
  }
  return fieldErrors;
}
