import type { Resolver } from "react-hook-form";
import {
  approvePurchaseInvoiceSchema,
  updatePurchaseInvoiceItemSchema,
  type ApprovePurchaseInvoiceInput,
  type MedicineCategory,
  type PurchaseInvoice,
  type PurchaseInvoiceItem,
  type UpdatePurchaseInvoiceItemInput,
} from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { blankAsUndefined } from "@/lib/form-shared";
import { collectSchemaErrors, nestErrors, type FlatErrors } from "./nested-errors";
import { needsConfirmation } from "./review-flags";

/** One extracted item of the bill. Text boxes are always strings (possibly empty). */
export type PurchaseItemFormValues = {
  /** The invoice item's id. (Not called "id": useFieldArray uses that name for its own key.) */
  itemId: string;
  /** "" = no catalog medicine linked, one is created on approval. */
  medicineId: string;
  /** Clean name for the new medicine, used only when no catalog medicine is linked. Optional. */
  medicineName: string;
  category: MedicineCategory;
  name: string;
  batchNumber: string;
  quantity: string;
  boxes: string;
  unitsPerPack: string;
  freeQty: string;
  purchasePrice: string;
  mrp: string;
  /** yyyy-mm-dd */
  expiryDate: string;
  saveAlias: boolean;
  /** Why a person must check this row (codes from the scan). Empty = nothing flagged. */
  reviewFlags: string[];
  /** The reviewer checked this row against the bill. Required before approving a flagged or expired row. */
  confirmed: boolean;
};

/** Everything the invoice review form holds. */
export type PurchaseFormValues = {
  vendorId: string;
  invoiceNumber: string;
  /** yyyy-mm-dd */
  invoiceDate: string;
  /** Optional. */
  totalAmount: string;
  /** Optional. */
  note: string;
  items: PurchaseItemFormValues[];
};

/** Hardest limits straight from the shared schemas, used for maxLength. */
export const PURCHASE_LIMITS = { invoiceNumber: 80, note: 500, itemName: 150, batchNumber: 60, medicineName: 150 } as const;

/* ------------------------------ Saved -> form ------------------------------ */

export function toDateInputValue(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export function itemToFormValues(item: PurchaseInvoiceItem): PurchaseItemFormValues {
  const medicine = (item as PurchaseInvoiceItem & { medicine?: { category?: MedicineCategory } | null }).medicine;
  return {
    itemId: item.id,
    medicineId: item.medicineId ?? "",
    medicineName: "",
    category: medicine?.category ?? "TABLET",
    name: item.name,
    batchNumber: item.batchNumber ?? "",
    quantity: String(item.quantity),
    boxes: String(item.boxes),
    unitsPerPack: String(item.unitsPerPack || 10),
    freeQty: String(item.freeQty ?? 0),
    purchasePrice: String(item.purchasePrice ?? 0),
    mrp: String(item.mrp ?? 0),
    expiryDate: toDateInputValue(item.expiryDate),
    saveAlias: true,
    reviewFlags: item.reviewFlags ?? [],
    confirmed: false,
  };
}

/** Fee rows (COD, platform, delivery) are not medicines: they stay out of the form and never reach stock. */
const isFeeRow = (item: PurchaseInvoiceItem) => item.status === "NOT_MEDICINE";

export const feeRowsOf = (invoice: PurchaseInvoice): PurchaseInvoiceItem[] => (invoice.items ?? []).filter(isFeeRow);

export const invoiceToFormValues = (invoice: PurchaseInvoice): PurchaseFormValues => ({
  vendorId: invoice.vendorId ?? "",
  invoiceNumber: invoice.invoiceNumber ?? "",
  invoiceDate: toDateInputValue(invoice.invoiceDate),
  totalAmount: String(invoice.totalAmount ?? 0),
  note: invoice.note ?? "",
  items: (invoice.items ?? []).filter((item) => !isFeeRow(item)).map(itemToFormValues),
});

/* -------------------------------- Validation ------------------------------- */

const custom = (message: string) => ({ type: "custom", message });

/** The six number boxes of an item. Blank is an error: it is never read as 0 (or 10). */
const NUMBER_FIELDS = [
  { key: "quantity", label: "Quantity", integer: true, min: 0 },
  { key: "boxes", label: "Boxes", integer: true, min: 0 },
  { key: "unitsPerPack", label: "Units per pack", integer: true, min: 1, savedMax: 1000 },
  { key: "freeQty", label: "Free quantity", integer: true, min: 0 },
  { key: "purchasePrice", label: "Rate", integer: false, min: 0 },
  { key: "mrp", label: "MRP", integer: false, min: 0 },
] as const;

function numberMessage(value: string, field: (typeof NUMBER_FIELDS)[number], forSavedDraft: boolean): string | null {
  const text = value.trim();
  if (text === "") return `${field.label} is required.`;
  const number = Number(text);
  if (!Number.isFinite(number)) return `${field.label} must be a number.`;
  if (field.integer && !Number.isInteger(number)) return `${field.label} must be a whole number.`;
  if (number < field.min) return field.min === 1 ? `${field.label} must be at least 1.` : `${field.label} cannot be negative.`;
  if (forSavedDraft && "savedMax" in field && number > field.savedMax) return `${field.label} cannot exceed ${field.savedMax}.`;
  return null;
}

/** The checks the shared schemas cannot make well (blank numbers read as 0, raw zod wording). Keys are item field names. */
function itemFieldMessages(item: PurchaseItemFormValues, forSavedDraft: boolean): Record<string, string> {
  const messages: Record<string, string> = {};
  if (item.name.trim() === "") messages.name = "Bill name is required.";
  for (const field of NUMBER_FIELDS) {
    const message = numberMessage(item[field.key], field, forSavedDraft);
    if (message) messages[field.key] = message;
  }
  return messages;
}

const numbers = (item: PurchaseItemFormValues) => ({
  quantity: item.quantity.trim(),
  boxes: item.boxes.trim(),
  unitsPerPack: item.unitsPerPack.trim(),
  freeQty: item.freeQty.trim(),
  purchasePrice: item.purchasePrice.trim(),
  mrp: item.mrp.trim(),
});

const approveItemRaw = (item: PurchaseItemFormValues) => ({
  medicineId: item.medicineId,
  medicineName: item.medicineId ? undefined : blankAsUndefined(item.medicineName),
  category: item.category,
  name: item.name,
  batchNumber: item.batchNumber,
  ...numbers(item),
  expiryDate: item.expiryDate,
  saveAlias: item.saveAlias,
  // Which scanned row this is, and that the reviewer checked it. A row without an id was added by hand.
  draftItemId: item.itemId || undefined,
  confirmed: item.confirmed,
});

const approveRaw = (values: PurchaseFormValues) => ({
  vendorId: values.vendorId,
  invoiceNumber: values.invoiceNumber,
  invoiceDate: values.invoiceDate,
  totalAmount: blankAsUndefined(values.totalAmount)?.trim(),
  note: values.note,
  items: values.items.map(approveItemRaw),
});

/** A draft row may still lack an expiry (it is required only to approve), so it is saved with the "update" rules. */
const updateItemRaw = (item: PurchaseItemFormValues) => ({
  medicineId: item.medicineId,
  category: item.category,
  name: item.name,
  batchNumber: item.batchNumber,
  ...numbers(item),
  expiryDate: item.expiryDate,
});

/** Approval rules: the shared approvePurchaseInvoiceSchema, same as the backend, plus the item checks above. */
async function validateApprove(values: PurchaseFormValues): Promise<FlatErrors> {
  const errors = await collectSchemaErrors(approvePurchaseInvoiceSchema, approveRaw(values));
  const totalText = values.totalAmount.trim();
  if (totalText !== "" && !(Number.isFinite(Number(totalText)) && Number(totalText) >= 0)) {
    errors.totalAmount = custom(Number.isFinite(Number(totalText)) ? "Total amount cannot be negative." : "Total amount must be a number.");
  }
  values.items.forEach((item, index) => {
    for (const [field, message] of Object.entries(itemFieldMessages(item, false))) errors[`items.${index}.${field}`] = custom(message);
    // Same rule as the backend: a flagged or expired row cannot add stock until the reviewer confirms it.
    if (needsConfirmation(item) && !item.confirmed) {
      errors[`items.${index}.confirmed`] = custom("Check this row against the bill and confirm it before approving.");
    }
  });
  return errors;
}

/** The resolver react-hook-form uses for the whole form (it runs when approving). */
export const purchaseResolver = (async (values: PurchaseFormValues) => {
  const errors = await validateApprove(values);
  return Object.keys(errors).length > 0 ? { values: {}, errors: nestErrors(errors) } : { values, errors: {} };
}) as unknown as Resolver<PurchaseFormValues>;

/** The exact request body for approving. Call it only for values that already passed validation. */
export const toApproveInput = (values: PurchaseFormValues): ApprovePurchaseInvoiceInput =>
  approvePurchaseInvoiceSchema.parse(approveRaw(values));

/** Messages for one row about to be saved as a draft. Keys are item field names; empty means it can be saved. */
export async function validateItemForSave(item: PurchaseItemFormValues): Promise<Record<string, string>> {
  const errors = await collectSchemaErrors(updatePurchaseInvoiceItemSchema, updateItemRaw(item));
  const messages = Object.fromEntries(Object.entries(errors).map(([field, error]) => [field, error.message]));
  return { ...messages, ...itemFieldMessages(item, true) };
}

/** The exact request body for saving one draft row. Call it only after validateItemForSave returned nothing. */
export const toItemUpdateInput = (item: PurchaseItemFormValues): UpdatePurchaseInvoiceItemInput =>
  updatePurchaseInvoiceItemSchema.parse(updateItemRaw(item));

/* ---------------------------------- Errors --------------------------------- */

const HEADER_FIELDS = ["vendorId", "invoiceNumber", "invoiceDate", "totalAmount", "note"];
const ITEM_FIELDS = ["medicineId", "category", "name", "batchNumber", "quantity", "boxes", "unitsPerPack", "freeQty", "purchasePrice", "mrp", "expiryDate"];

/** Backend refusals that belong to one header field. The backend's own message is the clearest text. */
const CODE_FIELD: Record<string, string> = {
  INVOICE_ALREADY_EXISTS: "invoiceNumber",
  VENDOR_NOT_FOUND: "vendorId",
  VENDOR_INACTIVE: "vendorId",
};

/** The invoice changed or went away meanwhile (approved, rejected, still processing...): reload it to show the truth. */
const REFRESH_CODES = new Set([
  "INVOICE_NOT_FOUND",
  "INVOICE_ITEM_NOT_FOUND",
  "INVOICE_ALREADY_APPROVED",
  "INVOICE_REJECTED",
  "INVOICE_STILL_PROCESSING",
  // The scanned rows or their flags changed (for example after a retry): show the current ones.
  "UNCONFIRMED_REVIEW_ITEMS",
  "INVALID_DRAFT_ITEM",
]);

export type PurchaseFormFailure = {
  /** Form field name ("vendorId", "items.2.quantity") -> message. */
  fieldErrors: Record<string, string>;
  /** The invoice must be reloaded. */
  refresh: boolean;
};

/**
 * Turns whatever went wrong into messages for the right fields. Pass `itemIndex` when saving one row: the backend
 * then names item fields without a prefix. The message itself is also shown by the global error toast. Never throws.
 */
export function mapPurchaseError(error: unknown, options: { itemIndex?: number } = {}): PurchaseFormFailure {
  const failure: PurchaseFormFailure = { fieldErrors: {}, refresh: false };
  if (!(error instanceof ApiError)) return failure;

  failure.refresh = Boolean(error.code && REFRESH_CODES.has(error.code));

  const headerField = error.code ? CODE_FIELD[error.code] : undefined;
  if (headerField && options.itemIndex === undefined) failure.fieldErrors[headerField] = error.message;

  if (error.code === "VALIDATION_ERROR" && Array.isArray(error.details)) {
    for (const detail of error.details as { field?: unknown; message?: unknown }[]) {
      if (typeof detail?.field !== "string" || typeof detail.message !== "string") continue;
      const target =
        options.itemIndex === undefined
          ? HEADER_FIELDS.includes(detail.field) || /^items\.\d+\.\w+$/.test(detail.field)
            ? detail.field
            : null
          : ITEM_FIELDS.includes(detail.field)
            ? `items.${options.itemIndex}.${detail.field}`
            : null;
      if (target && !failure.fieldErrors[target]) failure.fieldErrors[target] = detail.message;
    }
  }
  return failure;
}
