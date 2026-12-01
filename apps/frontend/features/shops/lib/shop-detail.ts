import type { PaginatedShopResponse, ShopResponse } from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";

/**
 * Rules for the shop details page, with no React in them so they can be tested directly.
 */

/** Shop ids and slugs only ever contain letters, numbers, "-" and "_". Anything else cannot exist. */
const SHOP_IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export const isValidShopIdentifier = (value: string) => SHOP_IDENTIFIER_PATTERN.test(value);

export type ShopLoadProblem = {
  kind: "not-found" | "unauthorized" | "forbidden" | "network" | "server";
  title: string;
  message: string;
  /** Whether trying again can help. */
  retryable: boolean;
};

export const SHOP_NOT_FOUND: ShopLoadProblem = {
  kind: "not-found",
  title: "Shop not found",
  message: "This shop doesn't exist or it was removed.",
  retryable: false,
};

/** Why a shop could not be shown, in words for the user. */
export function describeShopLoadError(error: unknown): ShopLoadProblem {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.code === "SHOP_NOT_FOUND" || error.code === "INVALID_IDENTIFIER") return SHOP_NOT_FOUND;
    if (error.status === 401) {
      return { kind: "unauthorized", title: "Session expired", message: "Please sign in again to continue.", retryable: false };
    }
    if (error.status === 403) {
      return { kind: "forbidden", title: "No permission", message: "You don't have permission to view this shop.", retryable: false };
    }
    if (error.status === 0) {
      return { kind: "network", title: "Can't reach the server", message: "Check your connection and try again.", retryable: true };
    }
  }
  return { kind: "server", title: "Couldn't load this shop", message: getErrorFriendlyMessage(error), retryable: true };
}

/**
 * Looks for a shop (by id) in the cached shop lists, so the details page can open at once
 * with what the list already knows. The real request still runs and replaces it.
 */
export function findShopInLists(
  lists: ReadonlyArray<readonly [unknown, PaginatedShopResponse | undefined]>,
  id: string,
): ShopResponse | undefined {
  for (const [, page] of lists) {
    const shop = page?.data?.find((item) => item.id === id);
    if (shop) return { success: true, data: shop };
  }
  return undefined;
}
