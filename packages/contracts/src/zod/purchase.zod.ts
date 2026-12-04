import { z } from "zod";
import { clearableText, hasAnyField, optionalPhone, optionalText, AT_LEAST_ONE_FIELD } from "./shop.zod";

/* --------------------------------- Vendor --------------------------------- */

export const createVendorSchema = z.object({
  name: z
    .string({ error: "Vendor name is required." })
    .trim()
    .min(2, "Vendor name must be at least 2 characters.")
    .max(120, "Vendor name cannot exceed 120 characters."),
  gstin: optionalText("GSTIN", 20).transform((val) => (val ? val.toUpperCase() : undefined)),
  phone: optionalPhone,
  address: optionalText("Address", 300),
});

export const updateVendorSchema = z
  .object({
    name: createVendorSchema.shape.name.optional(),
    gstin: clearableText("GSTIN", 20).transform((val) =>
      typeof val === "string" ? val.toUpperCase() : val,
    ),
    phone: clearableText("Phone", 40),
    address: clearableText("Address", 300),
    isActive: z.boolean().optional(),
  })
  .refine(hasAnyField, AT_LEAST_ONE_FIELD);

export const listVendorsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  isActive: z.enum(["true", "false", "all"]).optional(),
});

/* ---------------------------- Purchase / Bill ----------------------------- */

export const scanBillSchema = z.object({
  vendorId: optionalText("Vendor ID", 100),
  vendorName: optionalText("Vendor name", 120),
  invoiceNumber: optionalText("Invoice number", 80),
  invoiceDate: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.date({ error: "Invalid invoice date." }).optional(),
  ),
  billImageUrl: z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z.string().trim().url("Bill image must be a valid URL.").optional(),
  ),
  note: optionalText("Note", 500),
});

export const listPurchaseInvoicesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  search: z.string().trim().optional(),
  vendorId: z.string().trim().optional(),
  status: z.enum(["UPLOADING", "PROCESSING", "DRAFT", "APPROVED", "REJECTED", "FAILED", "all"]).optional(),
  sortBy: z.enum(["createdAt", "invoiceDate", "totalAmount", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const approvePurchaseItemSchema = z
  .object({
    medicineId: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? null : val),
      z.string().trim().min(1).nullable().optional(),
    ),
    medicineName: optionalText("Medicine name", 150),
    strength: optionalText("Strength", 60),
    brandName: optionalText("Brand name", 150),
    genericName: optionalText("Generic name", 150),
    manufacturer: optionalText("Manufacturer", 120),
    category: z.enum(["TABLET", "CAPSULE", "SYRUP", "INJECTION", "OINTMENT", "DROPS", "OTHER"]).optional(),
    baseUnit: optionalText("Base unit", 30),
    allowLoose: z.boolean().optional(),
    name: z.string({ error: "Item name is required." }).trim().min(1).max(150),
    batchNumber: z.string().trim().max(60).default(""),
    quantity: z.coerce.number().int().nonnegative("Quantity cannot be negative."),
    boxes: z.coerce.number().int().nonnegative().default(0),
    unitsPerPack: z.coerce.number().int().positive("Units per pack must be at least 1.").default(10),
    purchasePrice: z.coerce.number().nonnegative("Purchase price cannot be negative.").default(0),
    mrp: z.coerce.number().nonnegative("MRP cannot be negative.").default(0),
    expiryDate: z.coerce.date({ error: "Valid expiry date is required for stock." }),
    freeQty: z.coerce.number().int().nonnegative().default(0),
    saveAlias: z.boolean().optional().default(false),
    // The scanned row this item came from. Leave out for a row added by hand.
    draftItemId: z.string().trim().min(1).optional(),
    // The reviewer checked this row against the bill. Required for flagged or expired rows.
    confirmed: z.boolean().optional().default(false),
  })
  .refine((item) => item.quantity + item.freeQty > 0, {
    message: "Total stock quantity (quantity + freeQty) must be greater than 0.",
    path: ["quantity"],
  });

export const approvePurchaseInvoiceSchema = z.object({
  vendorId: z.string({ error: "Vendor selection is required before approval." }).trim().min(1, "Vendor selection is required."),
  invoiceNumber: z
    .string({ error: "Invoice number is required before approval." })
    .trim()
    .min(1, "Invoice number is required.")
    .max(80, "Invoice number cannot exceed 80 characters."),
  invoiceDate: z.coerce.date({ error: "Valid invoice date is required before approval." }),
  items: z.array(approvePurchaseItemSchema).min(1, "At least one item is required to approve an invoice."),
  totalAmount: z.coerce.number().nonnegative().optional(),
  note: optionalText("Note", 500),
});

export const rejectPurchaseInvoiceSchema = z.object({
  reason: optionalText("Reason", 500),
});

export const updatePurchaseInvoiceItemSchema = z
  .object({
    medicineId: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? null : val),
      z.string().trim().min(1).nullable().optional(),
    ),
    name: z.string().trim().min(1, "Item name cannot be empty.").max(150).optional(),
    batchNumber: z.string().trim().max(60).optional(),
    quantity: z.coerce.number().int().nonnegative("Quantity cannot be negative.").optional(),
    boxes: z.coerce.number().int().nonnegative("Boxes cannot be negative.").optional(),
    unitsPerPack: z.coerce.number().int().positive("Units per pack must be at least 1.").max(1000).optional(),
    freeQty: z.coerce.number().int().nonnegative("Free quantity cannot be negative.").optional(),
    purchasePrice: z.coerce.number().nonnegative("Purchase price cannot be negative.").optional(),
    mrp: z.coerce.number().nonnegative("MRP cannot be negative.").optional(),
    expiryDate: z.preprocess(
      (val) => (val === "" ? null : val),
      z.coerce.date({ error: "Invalid expiry date." }).nullable().optional(),
    ),
    expiryRaw: z.preprocess(
      (val) => (val === "" ? null : val),
      z.string().trim().max(20).nullable().optional(),
    ),
    category: z.enum(["TABLET", "CAPSULE", "SYRUP", "INJECTION", "OINTMENT", "DROPS", "OTHER"]).optional(),
    totalAmount: z.coerce.number().nonnegative("Total amount cannot be negative.").optional(),
  })
  .refine(hasAnyField, AT_LEAST_ONE_FIELD);
