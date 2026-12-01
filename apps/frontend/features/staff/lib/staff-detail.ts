import type { PaginatedStaffResponse, StaffResponse } from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";

/** Rules for the staff details page, with no React in them so they can be tested directly. */

/** Membership ids only ever contain letters, numbers, "-" and "_". Anything else cannot exist. */
const STAFF_IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export const isValidStaffIdentifier = (value: string) => STAFF_IDENTIFIER_PATTERN.test(value);

export type StaffLoadProblem = {
  kind: "not-found" | "unauthorized" | "forbidden" | "network" | "server";
  title: string;
  message: string;
  /** Whether trying again can help. */
  retryable: boolean;
};

export const STAFF_NOT_FOUND: StaffLoadProblem = {
  kind: "not-found",
  title: "Staff member not found",
  message: "This staff member doesn't exist or was removed.",
  retryable: false,
};

/** Why a staff member could not be shown, in words for the user. */
export function describeStaffLoadError(error: unknown): StaffLoadProblem {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.code === "STAFF_NOT_FOUND" || error.code === "INVALID_STAFF_ID") return STAFF_NOT_FOUND;
    if (error.status === 401) {
      return { kind: "unauthorized", title: "Session expired", message: "Please sign in again to continue.", retryable: false };
    }
    if (error.status === 403) {
      return { kind: "forbidden", title: "No permission", message: "You don't have permission to view staff.", retryable: false };
    }
    if (error.status === 0) {
      return { kind: "network", title: "Can't reach the server", message: "Check your connection and try again.", retryable: true };
    }
  }
  return { kind: "server", title: "Couldn't load this staff member", message: getErrorFriendlyMessage(error), retryable: true };
}

/** Looks for a staff member in the cached lists, so the details page can open at once. The real request replaces it. */
export function findStaffInLists(
  lists: ReadonlyArray<readonly [unknown, PaginatedStaffResponse | undefined]>,
  id: string,
): StaffResponse | undefined {
  for (const [, page] of lists) {
    const member = page?.data?.find((item) => item.id === id);
    if (member) return { success: true, data: member };
  }
  return undefined;
}
