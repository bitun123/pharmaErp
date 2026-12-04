import type { Resolver } from "react-hook-form";
import { zodResolver } from "@repo/contracts";
import type { ZodTypeAny } from "zod";
import { ApiError } from "@/lib/client";

/** Pieces shared by the forms that validate with the shared zod schemas (medicine, stock, purchase, vendor...). */

export type FieldErrors = Record<string, { type: string; message: string }>;

/** Runs the shared schema over the raw values and returns the first message per field. */
export async function validateWithSchema(schema: ZodTypeAny, raw: unknown): Promise<FieldErrors> {
  const result = await zodResolver(schema)(raw);
  return { ...result.errors };
}

/**
 * Wraps a validate function as the resolver react-hook-form expects. A form that needs outside information while
 * validating (for example the saved values it started from) passes it through useForm's `context` option.
 */
export function formResolver<Values extends Record<string, unknown>, Context = undefined>(
  validate: (values: Values, context: Context) => Promise<FieldErrors>,
) {
  const resolver = async (values: Values, context: Context) => {
    const errors = await validate(values, context);
    return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} };
  };
  return resolver as unknown as Resolver<Values, Context>;
}

/** An empty text box means "not provided". Everything else is passed through as typed. */
export const blankAsUndefined = (value: string): string | undefined => (value.trim() === "" ? undefined : value);

/** What the form must do after the backend refused a save. The message itself is shown by the global error toast. */
export type FormFailure<Field extends string> = {
  /** Messages to put next to specific fields. */
  fieldErrors: Partial<Record<Field, string>>;
  /** The item does not exist any more (for example removed in another tab): close the form and refresh. */
  gone: boolean;
};

export type FormErrorOptions<Field extends string> = {
  /** Backend error codes that mean "this item no longer exists". */
  goneCodes?: readonly string[];
  /** Backend error codes that belong to one field. The backend's own message is shown unless `message` is given. */
  codeFields?: Record<string, { field: Field; message?: string }>;
};

/** Turns whatever went wrong while saving into messages for the right fields. Never throws. */
export function mapFormError<Field extends string>(
  error: unknown,
  fields: readonly Field[],
  options: FormErrorOptions<Field> = {},
): FormFailure<Field> {
  const failure: FormFailure<Field> = { fieldErrors: {}, gone: false };
  if (!(error instanceof ApiError)) return failure;

  if (error.code && options.goneCodes?.includes(error.code)) {
    failure.gone = true;
    return failure;
  }

  const codeField = error.code ? options.codeFields?.[error.code] : undefined;
  if (codeField) {
    failure.fieldErrors[codeField.field] = codeField.message ?? error.message;
    return failure;
  }

  if (error.code === "VALIDATION_ERROR" && Array.isArray(error.details)) {
    for (const item of error.details as { field?: unknown; message?: unknown }[]) {
      const field = fields.find((name) => name === item?.field);
      if (field && typeof item.message === "string" && !failure.fieldErrors[field]) failure.fieldErrors[field] = item.message;
    }
  }
  return failure;
}
