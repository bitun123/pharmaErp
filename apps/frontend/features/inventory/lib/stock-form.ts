import { manualStockUpdateSchema, type ManualStockUpdateInput } from "@repo/contracts";
import { blankAsUndefined, formResolver, mapFormError, validateWithSchema, type FieldErrors } from "@/lib/form-shared";

/** Everything the "Manual Stock Update" form holds. Text boxes are always strings (possibly empty). */
export type StockMode = "ADJUST" | "SET";

export type StockFormValues = {
  medicineId: string;
  /** Optional: blank means "no batch number". */
  batchNumber: string;
  mode: StockMode;
  quantity: string;
  /** Optional, MM/YY. The backend needs it only when this creates a new batch. */
  expiryRaw: string;
  /** Optional. */
  purchasePrice: string;
  /** Optional. */
  mrp: string;
};

export const STOCK_FORM_DEFAULTS: StockFormValues = {
  medicineId: "",
  batchNumber: "",
  mode: "ADJUST",
  quantity: "",
  expiryRaw: "",
  purchasePrice: "",
  mrp: "",
};

/** Hardest limits straight from the shared schema, used for maxLength. */
export const STOCK_LIMITS = { batchNumber: 60, expiryRaw: 10 } as const;

const FORM_FIELDS = ["medicineId", "batchNumber", "mode", "quantity", "expiryRaw", "purchasePrice", "mrp"] as const;

/**
 * Same rule as the backend (inventory/service.ts parseExpiryRaw): month 1-12, then a 2 or 4 digit year (2000-2100),
 * separated by "/" or "-".
 */
export function isValidExpiryRaw(raw: string): boolean {
  const match = raw.trim().match(/^(\d{1,2})\s*[/-]\s*(\d{2,4})$/);
  if (!match) return false;
  const month = Number(match[1]);
  const rawYear = Number(match[2]);
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;
  return month >= 1 && month <= 12 && year >= 2000 && year <= 2100;
}

const rawBody = (values: StockFormValues) => ({
  medicineId: values.medicineId,
  batchNumber: values.batchNumber.trim(),
  mode: values.mode,
  quantity: values.quantity.trim(),
  expiryRaw: blankAsUndefined(values.expiryRaw)?.trim(),
  purchasePrice: blankAsUndefined(values.purchasePrice)?.trim(),
  mrp: blankAsUndefined(values.mrp)?.trim(),
});

const error = (message: string) => ({ type: "custom", message });

/**
 * Validation with the same rules as the backend (the shared manualStockUpdateSchema), plus the checks the schema
 * cannot make: a blank quantity (the schema would read it as 0), a negative exact stock (stock can never be
 * negative), and the MM/YY expiry format. Whether an ADJUST would take an existing batch below 0 only the backend
 * knows (it holds the current quantity), and it refuses with INSUFFICIENT_STOCK.
 */
async function validateStock(values: StockFormValues): Promise<FieldErrors> {
  const errors = await validateWithSchema(manualStockUpdateSchema, rawBody(values));

  if (errors.medicineId) errors.medicineId = error("Please select a medicine.");

  const quantity = values.quantity.trim();
  if (quantity === "") errors.quantity = error("Quantity is required.");
  else if (!errors.quantity && values.mode === "SET" && Number(quantity) < 0) {
    errors.quantity = error("Exact stock cannot be negative.");
  }

  if (!errors.expiryRaw && values.expiryRaw.trim() !== "" && !isValidExpiryRaw(values.expiryRaw)) {
    errors.expiryRaw = error("Enter the expiry as MM/YY, for example 05/29.");
  }
  return errors;
}

/** The resolver react-hook-form uses for this form. */
export const stockResolver = formResolver<StockFormValues>(validateStock);

/** The exact request body for POST /api/inventory/stock/manual. Call it only for values that already passed validation. */
export const toManualStockInput = (values: StockFormValues): ManualStockUpdateInput => manualStockUpdateSchema.parse(rawBody(values));

/** Backend refusals that belong to one field. The backend's own message is the clearest text, so it is used as is. */
const CODE_FIELDS = {
  EXPIRY_DATE_REQUIRED: { field: "expiryRaw" },
  INVALID_EXPIRY_RAW: { field: "expiryRaw" },
  INSUFFICIENT_STOCK: { field: "quantity" },
  INVALID_QUANTITY: { field: "quantity" },
} as const;

/** Turns whatever went wrong while saving into messages for the right fields. Never throws. */
export const mapStockError = (error: unknown) =>
  mapFormError(error, FORM_FIELDS, { goneCodes: ["MEDICINE_NOT_FOUND"], codeFields: CODE_FIELDS });
