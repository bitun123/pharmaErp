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

/** True when `value` has at most 2 decimal places (float-safe). */
const hasTwoDecimalsAtMost = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

const nameField = z
  .string({ error: "Medicine name is required." })
  .trim()
  .min(2, "Medicine name must be at least 2 characters long.")
  .max(150, "Medicine name cannot exceed 150 characters.");

const unitField = z
  .string({ error: "Unit is required." })
  .trim()
  .min(1, "Unit is required.")
  .max(30, "Unit cannot exceed 30 characters.");

const gstRateField = z
  .number({ error: "GST rate is required and must be a number." })
  .min(0, "GST rate cannot be negative.")
  .max(100, "GST rate cannot exceed 100.")
  .refine(hasTwoDecimalsAtMost, "GST rate can have at most 2 decimal places.");

const mrpNumber = z
  .number({ error: "MRP must be a number." })
  .min(0, "MRP cannot be negative.")
  .max(9_999_999_999.99, "MRP is too large.")
  .refine(hasTwoDecimalsAtMost, "MRP can have at most 2 decimal places.");

const barcodeText = z
  .string()
  .trim()
  .max(50, "Barcode cannot exceed 50 characters.")
  .regex(BARCODE_REGEX, BARCODE_MESSAGE);

/**
 * Zod validation schema for adding a medicine to the signed-in user's shop catalog.
 * Empty strings and null mean "not provided" for the optional fields.
 */
export const createMedicineSchema = z.object({
  name: nameField,
  strength: optionalText("Strength", 50),
  genericName: optionalText("Generic name", 150),
  manufacturer: optionalText("Manufacturer", 150),
  category: optionalText("Category", 100),
  unit: unitField,
  gstRate: gstRateField,
  mrp: mrpNumber.nullable().optional().transform((val) => val ?? undefined),
  barcode: barcodeText
    .nullable()
    .optional()
    .or(z.literal(""))
    .transform((val) => (val ? val : undefined)),
});

/**
 * Zod validation schema for updating a medicine. Any subset of fields may be sent.
 * For the optional fields (strength, genericName, manufacturer, category, mrp, barcode):
 * null (or "") clears the value and omitting the key leaves it unchanged.
 */
export const updateMedicineSchema = z
  .object({
    name: nameField.optional(),
    strength: clearableText("Strength", 50),
    genericName: clearableText("Generic name", 150),
    manufacturer: clearableText("Manufacturer", 150),
    category: clearableText("Category", 100),
    unit: unitField.optional(),
    gstRate: gstRateField.optional(),
    mrp: mrpNumber.nullable().optional(),
    barcode: barcodeText
      .nullable()
      .or(z.literal(""))
      .optional()
      .transform((val) => (val === undefined ? undefined : val ? val : null)),
  })
  .refine(hasAnyField, AT_LEAST_ONE_FIELD);

/** Zod validation schema for deleting a medicine. A reason is always required. */
export const deleteMedicineSchema = z.object({
  reason: reasonText.min(
    REASON_MIN_LENGTH,
    `A reason of at least ${REASON_MIN_LENGTH} characters is required.`
  ),
});

/** Zod validation schema for listing medicines with search, filter, pagination and sorting. */
export const listMedicinesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  search: z.string().trim().optional(),
  category: z.string().trim().optional(),
  sortBy: z.enum(["createdAt", "name", "gstRate", "mrp"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
