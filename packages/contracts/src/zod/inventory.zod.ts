import { z } from "zod";
import {
  AT_LEAST_ONE_FIELD,
  REASON_MIN_LENGTH,
  clearableText,
  hasAnyField,
  optionalText,
  reasonText,
} from "./shop.zod";

/** Barcode / SKU: letters, digits and . _ - / only, no spaces. */
export const BARCODE_REGEX = /^[A-Za-z0-9._\-/]+$/;
const BARCODE_MESSAGE = "Barcode can only contain letters, numbers and . _ - /";

export const MEDICINE_CATEGORIES = [
  "TABLET",
  "CAPSULE",
  "SYRUP",
  "INJECTION",
  "OINTMENT",
  "DROPS",
  "OTHER",
] as const;

export const medicineCategorySchema = z.enum(MEDICINE_CATEGORIES);

/** True when `value` has at most 2 decimal places (float-safe). */
const hasTwoDecimalsAtMost = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

const nameField = z
  .string({ error: "Medicine name is required." })
  .trim()
  .min(2, "Medicine name must be at least 2 characters long.")
  .max(150, "Medicine name cannot exceed 150 characters.");

const baseUnitField = z
  .string()
  .trim()
  .min(1, "Base unit is required.")
  .max(30, "Base unit cannot exceed 30 characters.")
  .transform((val) => val.toUpperCase());

const gstRateField = z.coerce
  .number({ error: "GST rate must be a number." })
  .min(0, "GST rate cannot be negative.")
  .max(100, "GST rate cannot exceed 100.")
  .refine(hasTwoDecimalsAtMost, "GST rate can have at most 2 decimal places.");

const mrpNumber = z.coerce
  .number({ error: "MRP must be a number." })
  .min(0, "MRP cannot be negative.")
  .max(9_999_999_999.99, "MRP is too large.")
  .refine(hasTwoDecimalsAtMost, "MRP can have at most 2 decimal places.");

const packSizeField = z.coerce
  .number({ error: "Pack size must be a number." })
  .int("Pack size must be a whole number.")
  .positive("Pack size must be at least 1.")
  .max(1000, "Pack size cannot exceed 1000.");

const barcodeText = z
  .string()
  .trim()
  .max(50, "Barcode cannot exceed 50 characters.")
  .regex(BARCODE_REGEX, BARCODE_MESSAGE);

export const medicineLocationInputSchema = z.object({
  rack: clearableText("Rack", 50),
  shelf: clearableText("Shelf", 50),
  binOrBox: clearableText("Bin or box", 50),
});

export const upsertMedicineLocationSchema = medicineLocationInputSchema.refine(
  hasAnyField,
  AT_LEAST_ONE_FIELD,
);

/**
 * Zod validation schema for adding a medicine to the signed-in user's shop catalog.
 */
export const createMedicineSchema = z.object({
  name: nameField,
  strength: optionalText("Strength", 60),
  brandName: optionalText("Brand name", 150),
  genericName: optionalText("Generic name", 150),
  manufacturer: optionalText("Manufacturer", 120),
  category: medicineCategorySchema.default("TABLET"),
  packSize: packSizeField.default(10),
  baseUnit: baseUnitField.optional(),
  allowLoose: z.boolean().optional(),
  gstRate: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    gstRateField.optional(),
  ),
  mrp: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    mrpNumber.optional(),
  ),
  barcode: barcodeText
    .nullable()
    .optional()
    .or(z.literal(""))
    .transform((val) => (val ? val : undefined)),
  location: medicineLocationInputSchema.optional(),
});

/**
 * Zod validation schema for updating a medicine. Any subset of fields may be sent.
 */
export const updateMedicineSchema = z
  .object({
    name: nameField.optional(),
    strength: clearableText("Strength", 60),
    brandName: clearableText("Brand name", 150),
    genericName: clearableText("Generic name", 150),
    manufacturer: clearableText("Manufacturer", 120),
    category: medicineCategorySchema.optional(),
    packSize: packSizeField.optional(),
    baseUnit: baseUnitField.optional(),
    allowLoose: z.boolean().optional(),
    gstRate: z.preprocess((val) => (val === "" ? null : val), gstRateField.nullable().optional()),
    mrp: z.preprocess((val) => (val === "" ? null : val), mrpNumber.nullable().optional()),
    barcode: barcodeText
      .nullable()
      .or(z.literal(""))
      .optional()
      .transform((val) => (val === undefined ? undefined : val ? val : null)),
    isActive: z.boolean().optional(),
    location: medicineLocationInputSchema.optional(),
  })
  .refine(hasAnyField, AT_LEAST_ONE_FIELD);

/** Zod validation schema for soft-deleting a medicine. */
export const deleteMedicineSchema = z.object({
  reason: reasonText.min(
    REASON_MIN_LENGTH,
    `A reason of at least ${REASON_MIN_LENGTH} characters is required.`,
  ),
});

/** Zod validation schema for listing medicines with search, filter, pagination and sorting. */
export const listMedicinesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  category: z.enum([...MEDICINE_CATEGORIES, "all"]).optional(),
  isActive: z.enum(["true", "false", "all"]).optional(),
  sortBy: z.enum(["createdAt", "updatedAt", "name", "gstRate", "mrp"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

/* ---------------------------------- Stock ---------------------------------- */

export const listStockQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  medicineId: z.string().trim().optional(),
  expiryStatus: z.enum(["all", "expired", "expiringSoon", "healthy"]).default("all"),
  lowStock: z.enum(["true", "false", "all"]).default("all"),
  sortBy: z.enum(["expiryDate", "quantity", "createdAt", "updatedAt"]).default("expiryDate"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

export const manualStockUpdateSchema = z.object({
  medicineId: z.string({ error: "Medicine ID is required." }).trim().min(1, "Medicine ID is required."),
  batchNumber: z.string().trim().max(60).default(""),
  mode: z.enum(["ADJUST", "SET"]).default("ADJUST"),
  quantity: z.coerce.number().int("Quantity must be an integer."),
  unitsPerPack: z.coerce.number().int().positive("Units per pack must be at least 1.").max(1000).optional(),
  purchasePrice: z.coerce.number().nonnegative("Purchase price cannot be negative.").optional(),
  mrp: z.coerce.number().nonnegative("MRP cannot be negative.").optional(),
  vendorId: z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? null : val),
    z.string().trim().min(1).nullable().optional(),
  ),
  expiryDate: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.date({ error: "Invalid expiry date." }).optional(),
  ),
  expiryRaw: optionalText("Expiry (MM/YY)", 10),
  reason: optionalText("Reason", 300),
});

export const bulkStockRowSchema = z.object({
  medicineId: optionalText("Medicine ID", 100),
  medicineName: optionalText("Medicine name", 150),
  batchNumber: z.string().trim().max(60).default(""),
  mode: z.enum(["ADJUST", "SET"]).optional(),
  quantity: z.coerce.number().int("Quantity must be an integer."),
  unitsPerPack: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.number().int().positive().max(1000).optional(),
  ),
  purchasePrice: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.number().nonnegative().optional(),
  ),
  mrp: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.number().nonnegative().optional(),
  ),
  expiryDate: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.date({ error: "Invalid expiry date." }).optional(),
  ),
  expiryRaw: optionalText("Expiry (MM/YY)", 10),
});

export const bulkStockUpdateSchema = z.object({
  mode: z.enum(["ADJUST", "SET"]).default("SET"),
  csv: z.string().optional(),
  rows: z.array(z.record(z.string(), z.unknown())).optional(),
});
