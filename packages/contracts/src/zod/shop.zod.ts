import { z } from "zod";

/**
 * Slug regex:
 * - Lowercase alphanumeric characters
 * - Single hyphens between characters
 * - No leading, trailing, or consecutive hyphens
 */
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** ImageKit file ids are alphanumeric. Mirrors the check in the backend media service. */
export const FILE_ID_REGEX = /^[A-Za-z0-9]{8,64}$/;

const fileIdField = z
  .string()
  .trim()
  .regex(FILE_ID_REGEX, "Logo file ID is not valid.");

/**
 * Optional text for CREATE: empty string and null both mean "not provided".
 */
export const optionalText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} cannot exceed ${max} characters.`)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((val) => (val ? val : undefined));

/**
 * Optional text for UPDATE: undefined = leave unchanged, "" or null = clear the field.
 */
export const clearableText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} cannot exceed ${max} characters.`)
    .nullable()
    .optional()
    .transform((val) => (val === undefined ? undefined : val ? val : null));

/** Admin phone: optional "+" then 7 to 15 digits (E.164 style) once separators are removed. */
export const PHONE_REGEX = /^\+?\d{7,15}$/;
const PHONE_MESSAGE = "Phone must be 7 to 15 digits, with an optional leading + (e.g. +919876543210).";
const PHONE_RAW_MAX = 40;

/** Removes spaces, dashes, dots and brackets so "+91 98765-43210" is stored as "+919876543210". */
const normalizePhone = (value: string) => value.replace(/[\s\-.()]/g, "");

/**
 * Admin phone for CREATE: empty string and null both mean "not provided".
 */
export const optionalPhone = z
  .string()
  .trim()
  .max(PHONE_RAW_MAX, PHONE_MESSAGE)
  .nullable()
  .optional()
  .transform((val) => (val ? normalizePhone(val) : undefined))
  .refine((val) => val === undefined || PHONE_REGEX.test(val), PHONE_MESSAGE);

/**
 * Admin phone for UPDATE: undefined = leave unchanged, "" or null = clear the phone.
 */
export const clearablePhone = z
  .string()
  .trim()
  .max(PHONE_RAW_MAX, PHONE_MESSAGE)
  .nullable()
  .optional()
  .transform((val) => (val === undefined ? undefined : val ? normalizePhone(val) : null))
  .refine((val) => val === undefined || val === null || PHONE_REGEX.test(val), PHONE_MESSAGE);

/**
 * Zod validation schema for creating a new Shop.
 * Mirrors the Prisma `Shop` model and covers all client/server edge cases:
 * - Trims whitespace
 * - Enforces minimum and maximum name bounds
 * - Formats and validates slug (lowercase, URL-safe)
 * - Sanitizes optional fields (empty string converted to undefined)
 * - Accepts the logo as an uploaded ImageKit file id (the URL is resolved server-side)
 */
export const createShopSchema = z.object({
  name: z
    .string({
      error: "Shop name is required.",
    })
    .trim()
    .min(2, "Shop name must be at least 2 characters long.")
    .max(100, "Shop name cannot exceed 100 characters."),

  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Slug must be at least 2 characters long.")
    .max(60, "Slug cannot exceed 60 characters.")
    .regex(
      SLUG_REGEX,
      "Slug must contain only lowercase letters, numbers, and single hyphens (e.g. 'central-pharmacy-branch-1')."
    )
    .optional(),

  // The logo is uploaded first (POST /api/media/upload, folder "shops/logos").
  // Send the returned fileId; the server resolves the URL itself.
  logoFileId: fileIdField.optional().nullable().or(z.literal("")).transform((val) => (val ? val : undefined)),

  address: optionalText("Address", 300),

  adminName: z
    .string({
      error: "Admin name is required.",
    })
    .trim()
    .min(2, "Admin name must be at least 2 characters long.")
    .max(100, "Admin name cannot exceed 100 characters."),

  adminEmail: z
    .string({
      error: "Admin email is required.",
    })
    .trim()
    .toLowerCase()
    .email("Please provide a valid email address."),

  // Saved on the admin's user record (shown as the shop's contact number).
  adminPhone: optionalPhone,

  adminPassword: z
    .string()
    .min(8, "Password must be at least 8 characters long.")
    .max(128, "Password cannot exceed 128 characters.")
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((val) => (val ? val : undefined)),

  isActive: z.boolean().default(true).optional(),
});

/**
 * Zod validation schema for updating an existing Shop.
 * Any subset of fields may be sent. For `address` and `logoFileId`, null (or "")
 * clears the value and omitting the key leaves it unchanged.
 */
const updateShopFields = z.object({
    name: createShopSchema.shape.name.optional(),
    slug: createShopSchema.shape.slug,
    address: clearableText("Address", 300),
    logoFileId: fileIdField
      .nullable()
      .or(z.literal(""))
      .optional()
      .transform((val) => (val === undefined ? undefined : val ? val : null)),
    // Status (block / unblock) is NOT changed here: use setShopStatusSchema so a reason is recorded.
    // The shop's admin is fixed when the shop is created (and never changes), so there is no adminId here.
    // The phone of the shop's admin.
    adminPhone: clearablePhone,
  });

export const hasAnyField = (data: Record<string, unknown>) => Object.values(data).some((value) => value !== undefined);
export const AT_LEAST_ONE_FIELD = { message: "Provide at least one field to update." };

export const updateShopSchema = updateShopFields.refine(hasAnyField, AT_LEAST_ONE_FIELD);

/**
 * Zod validation schema for a shop admin editing their OWN shop: only the name, address and logo.
 * The slug, status and admin can only be changed by a super admin. Unknown keys are ignored.
 */
export const updateMyShopSchema = updateShopFields
  .pick({ name: true, address: true, logoFileId: true })
  .refine(hasAnyField, AT_LEAST_ONE_FIELD);

export const REASON_MIN_LENGTH = 3;
export const REASON_MAX_LENGTH = 500;

/** Reason text: trimmed and length-limited. Whether it is required depends on the action. */
export const reasonText = z
  .string({ error: "A reason is required." })
  .trim()
  .max(REASON_MAX_LENGTH, `Reason cannot exceed ${REASON_MAX_LENGTH} characters.`);

/**
 * Zod validation schema for deleting a shop. The shop id comes from the URL.
 * A reason is always required.
 */
export const deleteShopSchema = z.object({
  reason: reasonText.min(
    REASON_MIN_LENGTH,
    `A reason of at least ${REASON_MIN_LENGTH} characters is required.`
  ),
});

/**
 * Zod validation schema for blocking (isActive: false) or unblocking (isActive: true) a shop.
 * The shop id comes from the URL. A reason is required to block and optional to unblock.
 */
export const setShopStatusSchema = z
  .object({
    isActive: z.boolean({ error: "isActive (true or false) is required." }),
    reason: reasonText.optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (!data.isActive && (data.reason?.length ?? 0) < REASON_MIN_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: `A reason of at least ${REASON_MIN_LENGTH} characters is required to block a shop.`,
      });
    }
  })
  .transform((data) => ({ isActive: data.isActive, reason: data.reason || undefined }));

/**
 * Zod validation schema for an admin setting their password using the invitation/setup link.
 */
export const setAdminPasswordSchema = z.object({
  email: z
    .string({
      error: "Email is required.",
    })
    .trim()
    .toLowerCase()
    .email("Please provide a valid email address."),
  token: z
    .string({
      error: "Token is required.",
    })
    .trim()
    .min(1, "Token cannot be empty."),
  password: z
    .string({
      error: "Password is required.",
    })
    .min(8, "Password must be at least 8 characters long.")
    .max(128, "Password cannot exceed 128 characters."),
});

/**
 * Zod validation schema for listing shops with search, filter, pagination, and sorting.
 */
export const listShopsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  search: z.string().trim().optional(),
  isActive: z.enum(["true", "false", "all"]).optional(),
  sortBy: z
    .enum(["createdAt", "updatedAt", "name", "slug", "shopCode", "isActive"])
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
 