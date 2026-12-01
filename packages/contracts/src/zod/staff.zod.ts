import { z } from "zod";
import {
  AT_LEAST_ONE_FIELD,
  REASON_MIN_LENGTH,
  clearablePhone,
  clearableText,
  hasAnyField,
  optionalPhone,
  optionalText,
  reasonText,
} from "./shop.zod";

/** Permission keys (e.g. "billing:create") the admin wants a staff member to have. Checked server-side. */
const permissionKeys = z
  .array(z.string().trim().min(1, "Permission cannot be empty."))
  .max(50, "Too many permissions.");

/**
 * Zod validation schema for adding a staff member to the signed-in admin's shop.
 * The staff member gets an emailed link to choose their own password.
 */
export const createStaffSchema = z.object({
  name: z
    .string({ error: "Staff name is required." })
    .trim()
    .min(2, "Staff name must be at least 2 characters long.")
    .max(100, "Staff name cannot exceed 100 characters."),

  email: z
    .string({ error: "Staff email is required." })
    .trim()
    .toLowerCase()
    .email("Please provide a valid email address."),

  phone: optionalPhone,

  title: optionalText("Title", 100),

  permissions: permissionKeys.optional(),
});

/**
 * Zod validation schema for updating a staff member. Any subset of fields may be sent.
 * `title` and `phone`: null (or "") clears the value. `permissions` replaces the whole set.
 * The email cannot be changed.
 */
export const updateStaffSchema = z
  .object({
    name: createStaffSchema.shape.name.optional(),
    phone: clearablePhone,
    title: clearableText("Title", 100),
    permissions: permissionKeys.optional(),
  })
  .refine(hasAnyField, AT_LEAST_ONE_FIELD);

/**
 * Zod validation schema for blocking (isActive: false) or unblocking (isActive: true) a staff member.
 * A reason is required to block and optional to unblock.
 */
export const setStaffStatusSchema = z
  .object({
    isActive: z.boolean({ error: "isActive (true or false) is required." }),
    reason: reasonText.optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (!data.isActive && (data.reason?.length ?? 0) < REASON_MIN_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: `A reason of at least ${REASON_MIN_LENGTH} characters is required to block a staff member.`,
      });
    }
  })
  .transform((data) => ({ isActive: data.isActive, reason: data.reason || undefined }));

/** Zod validation schema for removing a staff member. A reason is always required. */
export const removeStaffSchema = z.object({
  reason: reasonText.min(
    REASON_MIN_LENGTH,
    `A reason of at least ${REASON_MIN_LENGTH} characters is required.`
  ),
});

/** Zod validation schema for listing staff with search, filter, pagination and sorting. */
export const listStaffQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  search: z.string().trim().optional(),
  isActive: z.enum(["true", "false", "all"]).optional(),
  sortBy: z.enum(["createdAt", "name", "email", "isActive"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
