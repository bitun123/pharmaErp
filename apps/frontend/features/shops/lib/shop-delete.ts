import { deleteShopSchema, type DeleteShopInput } from "@repo/contracts";
import { ApiError } from "@/lib/client";
import type { DeleteShopResponse } from "../api/shop.api";
import { mapSetShopStatusError, type StatusFailure } from "./shop-status";

/**
 * Rules for deleting a shop, with no React in them so every case can be tested directly.
 * Validation comes from the shared deleteShopSchema (a reason of at least 3 characters is always needed).
 * The failure messages are shared with blocking a shop (see shop-status.ts).
 */

/** The message to show under the reason box, or null when the reason is fine. Never throws. */
export function validateDeleteReason(reason: string): string | null {
  const result = deleteShopSchema.safeParse({ reason });
  if (result.success) return null;
  return result.error.issues[0]?.message ?? "Please check the reason.";
}

/** The request body for DELETE /api/shop/:id. Call it only for a reason that passed validation. */
export function toDeleteShopInput(reason: string): DeleteShopInput {
  return deleteShopSchema.parse({ reason });
}

/** What to show after the backend refused a delete. Only the permission message differs from blocking. */
export function mapDeleteShopError(error: unknown): StatusFailure {
  if (error instanceof ApiError && error.status === 403) {
    return { reasonError: null, formError: "You don't have permission to delete shops.", signIn: false, gone: false, refresh: false };
  }
  return mapSetShopStatusError(error);
}

export type DeleteShopResult = { ok: true; response: DeleteShopResponse } | { ok: false; failure: StatusFailure };

/** Validates, then sends with `send` (the real API call in the app). Never throws: failures come back as messages. */
export async function removeShop(
  reason: string,
  send: (input: DeleteShopInput) => Promise<DeleteShopResponse>,
): Promise<DeleteShopResult> {
  const reasonError = validateDeleteReason(reason);
  if (reasonError) return { ok: false, failure: { reasonError, formError: null, signIn: false, gone: false, refresh: false } };
  try {
    return { ok: true, response: await send(toDeleteShopInput(reason)) };
  } catch (error) {
    return { ok: false, failure: mapDeleteShopError(error) };
  }
}
