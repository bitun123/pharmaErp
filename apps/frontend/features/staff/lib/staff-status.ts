import { removeStaffSchema, setStaffStatusSchema, type RemoveStaffInput, type SetStaffStatusInput, type Staff, type StaffResponse } from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";
import type { RemoveStaffResponse } from "../api/staff.api";

/**
 * Rules for blocking, unblocking and removing a staff member, with no React in them so every case can be tested
 * directly. Validation comes from the shared setStaffStatusSchema and removeStaffSchema.
 */

/** What the status dialog does for a staff member in their current state. */
export function statusActionFor(staff: Pick<Staff, "isActive">) {
  return staff.isActive
    ? { nextIsActive: false, verb: "Block", title: "Block staff member", reasonRequired: true }
    : { nextIsActive: true, verb: "Unblock", title: "Unblock staff member", reasonRequired: false };
}

const firstReasonMessage = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  result.success ? null : (result.error?.issues.find((issue) => issue.path[0] === "reason")?.message ?? result.error?.issues[0]?.message ?? "Please check the reason.");

/** The message to show under the reason box when blocking or unblocking, or null when it is fine. Never throws. */
export const validateStatusReason = (nextIsActive: boolean, reason: string): string | null =>
  firstReasonMessage(setStaffStatusSchema.safeParse({ isActive: nextIsActive, reason }));

/** The message under the reason box when removing (a reason is always required), or null. Never throws. */
export const validateRemoveReason = (reason: string): string | null => firstReasonMessage(removeStaffSchema.safeParse({ reason }));

/** The request body for PATCH /api/staff/:id/status. Call it only for a reason that passed validation. */
export const toSetStaffStatusInput = (nextIsActive: boolean, reason: string): SetStaffStatusInput =>
  setStaffStatusSchema.parse({ isActive: nextIsActive, reason });

/** The request body for DELETE /api/staff/:id. Call it only for a reason that passed validation. */
export const toRemoveStaffInput = (reason: string): RemoveStaffInput => removeStaffSchema.parse({ reason });

/** What to show after the backend refused a block, unblock or removal. */
export type StaffActionFailure = {
  reasonError: string | null;
  formError: string | null;
  signIn: boolean;
  /** The staff member does not exist any more. */
  gone: boolean;
  /** The staff member changed meanwhile: refresh the screen's copy of them. */
  refresh: boolean;
};

const STATE_CODES = new Set(["STAFF_ALREADY_ACTIVE", "STAFF_ALREADY_BLOCKED", "STAFF_STATE_CHANGED"]);

const noFailure = (): StaffActionFailure => ({ reasonError: null, formError: null, signIn: false, gone: false, refresh: false });

export function mapStaffActionError(error: unknown, forbiddenMessage: string): StaffActionFailure {
  const failure = noFailure();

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
    failure.formError = forbiddenMessage;
    return failure;
  }
  if (error.code === "STAFF_NOT_FOUND") {
    failure.formError = "This staff member no longer exists. They may have been removed.";
    failure.gone = true;
    return failure;
  }
  if (error.code && STATE_CODES.has(error.code)) {
    failure.formError = `${error.message || "This staff member was changed by someone else."} The details have been refreshed.`;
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

export type ChangeStaffStatusResult = { ok: true; response: StaffResponse } | { ok: false; failure: StaffActionFailure };

/** Validates, then sends with `send` (the real API call). Never throws: failures come back as messages. */
export async function changeStaffStatus(
  nextIsActive: boolean,
  reason: string,
  send: (input: SetStaffStatusInput) => Promise<StaffResponse>,
): Promise<ChangeStaffStatusResult> {
  const reasonError = validateStatusReason(nextIsActive, reason);
  if (reasonError) return { ok: false, failure: { ...noFailure(), reasonError } };
  try {
    return { ok: true, response: await send(toSetStaffStatusInput(nextIsActive, reason)) };
  } catch (error) {
    return { ok: false, failure: mapStaffActionError(error, "You don't have permission to change this staff member's status.") };
  }
}

export type RemoveStaffResult = { ok: true; response: RemoveStaffResponse } | { ok: false; failure: StaffActionFailure };

/** Validates, then sends with `send`. Never throws: failures come back as messages. */
export async function removeStaffMember(
  reason: string,
  send: (input: RemoveStaffInput) => Promise<RemoveStaffResponse>,
): Promise<RemoveStaffResult> {
  const reasonError = validateRemoveReason(reason);
  if (reasonError) return { ok: false, failure: { ...noFailure(), reasonError } };
  try {
    return { ok: true, response: await send(toRemoveStaffInput(reason)) };
  } catch (error) {
    return { ok: false, failure: mapStaffActionError(error, "You don't have permission to remove staff.") };
  }
}
