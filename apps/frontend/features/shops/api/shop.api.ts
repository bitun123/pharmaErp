import { api } from "@/lib/client";
import type {
  CreateShopInput,
  CreateShopResponse,
  DeleteShopInput,
  ListShopsQuery,
  PaginatedShopResponse,
  SetShopStatusInput,
  ShopResponse,
  UpdateShopInput,
} from "@repo/contracts";

/** What DELETE /api/shop/:id answers with. */
export type DeleteShopResponse = { success: boolean; message?: string; data: { id: string } };

// The shop API on the backend (reached through the same-origin /api rewrite).
const SHOP = "/api/shop";

/** Backend query -> URL parameters. Empty search and the "all" status filter are left out. */
export function toRequestParams(query: ListShopsQuery): Record<string, string> {
  const params: Record<string, string> = {
    page: String(query.page),
    limit: String(query.limit),
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
  };
  if (query.search) params.search = query.search;
  if (query.isActive && query.isActive !== "all") params.isActive = query.isActive;
  return params;
}

/**
 * One page of shops. Search, filter, sort and paging are all done by the backend.
 * `signal` lets TanStack Query cancel a request that is no longer needed.
 */
export function listShops(query: ListShopsQuery, signal?: AbortSignal) {
  return api.get<PaginatedShopResponse>(SHOP, { params: toRequestParams(query), signal });
}

/**
 * Registers a shop and its admin. Send the `logoFileId` returned by the upload API (never a URL):
 * the backend looks the image up itself.
 */
export function createShop(input: CreateShopInput) {
  return api.post<CreateShopResponse>(SHOP, input);
}

/** One shop by id (or slug). Deleted shops answer 404 just like shops that never existed. */
export function getShop(idOrSlug: string, signal?: AbortSignal) {
  return api.get<ShopResponse>(`${SHOP}/${encodeURIComponent(idOrSlug)}`, { signal });
}

/**
 * Changes a shop. Send only the fields that changed. For `address` and `logoFileId`,
 * null clears the value and leaving the key out keeps it. The admin's own details cannot be changed here.
 */
export function updateShop(id: string, input: UpdateShopInput) {
  return api.patch<ShopResponse>(`${SHOP}/${encodeURIComponent(id)}`, input);
}

/**
 * Blocks (isActive: false) or unblocks (isActive: true) a shop. Blocking needs a reason and signs out the
 * shop's administrator and staff. The shop's other details cannot be changed here.
 */
export function setShopStatus(id: string, input: SetShopStatusInput) {
  return api.patch<ShopResponse>(`${SHOP}/${encodeURIComponent(id)}/status`, input);
}

/**
 * Deletes a shop (it is only hidden, never erased) and signs out its administrator and staff.
 * A reason is required. Needs the delete permission.
 */
export function deleteShop(id: string, input: DeleteShopInput) {
  return api.delete<DeleteShopResponse>(`${SHOP}/${encodeURIComponent(id)}`, input);
}
