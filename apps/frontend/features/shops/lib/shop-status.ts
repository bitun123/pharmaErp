import { setShopStatusSchema, type SetShopStatusInput, type Shop, type ShopResponse } from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";

/**
 * Rules for blocking and unblocking a shop, with no React in them so every case can be tested directly.
 * Validation comes from the shared setShopStatusSchema (a reason of at least 3 characters is needed to block).
 */

export const REASON_LIMIT = 500;

/** What the dialog does for a shop in its current state. */
export function statusActionFor(shop: Pick<Shop, "isActive">) {
  return shop.isActive
    ? { nextIsActive: false, verb: "Block", title: "Block shop", reasonRequired: true }
    : { nextIsActive: true, verb: "Unblock", title: "Unblock shop", reasonRequired: false };
}

/** The message to show under the reason box, or null when the reason is fine. Never throws. */
export function validateStatusReason(nextIsActive: boolean, reason: string): string | null {
  const result = setShopStatusSchema.safeParse({ isActive: nextIsActive, reason });
  if (result.success) return null;
  return result.error.issues.find((issue) => issue.path[0] === "reason")?.message ?? result.error.issues[0]?.message ?? "Please check the reason.";
}

/** The request body for PATCH /api/shop/:id/status. Call it only for a reason that passed validation. */
export function toSetShopStatusInput(nextIsActive: boolean, reason: string): SetShopStatusInput {
  return setShopStatusSchema.parse({ isActive: nextIsActive, reason });
}

/** What to show after the backend refused a block or unblock. */
export type StatusFailure = {
  reasonError: string | null;
  formError: string | null;
  signIn: boolean;
  /** The shop does not exist any more. */
  gone: boolean;
  /** The shop changed meanwhile: refresh the screen's copy of it. */
  refresh: boolean;
};

const STATE_CODES = new Set(["SHOP_ALREADY_ACTIVE", "SHOP_ALREADY_BLOCKED", "SHOP_STATE_CHANGED"]);

export function mapSetShopStatusError(error: unknown): StatusFailure {
  const failure: StatusFailure = { reasonError: null, formError: null, signIn: false, gone: false, refresh: false };

  if (!(error instanceof ApiError)) {
    failure.formError = getErrorFriendlyMessage(error);
    return failure;
  }
  if (error.status === 401) {
    failure.formError = "Your session expired. Please sign in again.";
    failure.signIn = true;
    return failure;
  }
  if (error.status === 403) {
    failure.formError = "You don't have permission to change this shop's status.";
    return failure;
  }
  if (error.code === "SHOP_NOT_FOUND") {
    failure.formError = "This shop no longer exists. It may have been deleted.";
    failure.gone = true;
    return failure;
  }
  if (error.code && STATE_CODES.has(error.code)) {
    failure.formError = `${error.message || "The shop was changed by someone else."} The shop has been refreshed.`;
    failure.refresh = true;
    return failure;
  }
  if (error.code === "VALIDATION_ERROR" && Array.isArray(error.details)) {
    const reason = (error.details as { field?: unknown; message?: unknown }[]).find((item) => item?.field === "reason");
    if (reason && typeof reason.message === "string") {
      failure.reasonError = reason.message;
      return failure;
    }
  }
  failure.formError = getErrorFriendlyMessage(error);
  return failure;
}

export type SetShopStatusResult = { ok: true; response: ShopResponse } | { ok: false; failure: StatusFailure };

/** Validates, then sends with `send` (the real API call in the app). Never throws: failures come back as messages. */
export async function changeShopStatus(
  nextIsActive: boolean,
  reason: string,
  send: (input: SetShopStatusInput) => Promise<ShopResponse>,
): Promise<SetShopStatusResult> {
  const reasonError = validateStatusReason(nextIsActive, reason);
  if (reasonError) return { ok: false, failure: { reasonError, formError: null, signIn: false, gone: false, refresh: false } };
  try {
    return { ok: true, response: await send(toSetShopStatusInput(nextIsActive, reason)) };
  } catch (error) {
    return { ok: false, failure: mapSetShopStatusError(error) };
  }
}
