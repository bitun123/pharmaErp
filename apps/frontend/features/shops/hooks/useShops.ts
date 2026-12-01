"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CreateShopInput,
  DeleteShopInput,
  ListShopsQuery,
  PaginatedShopResponse,
  SetShopStatusInput,
  ShopResponse,
  UpdateShopInput,
} from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { createShop, deleteShop, getShop, listShops, setShopStatus, updateShop } from "../api/shop.api";
import { findShopInLists, isValidShopIdentifier } from "../lib/shop-detail";
import { toListShopsQuery, type ShopListParams } from "../lib/shop-list-params";

/**
 * Every shop hook lives in this file: list, read one, create, update, block / unblock and delete.
 * (The logo upload and the list's address parameters are separate: see useLogoUpload and useShopListParams.)
 */

/**
 * Cache keys for shop data. Create / update / status / delete invalidate `shopKeys.lists()`
 * to refresh every cached list at once.
 */
export const shopKeys = {
  all: ["shops"] as const,
  lists: () => [...shopKeys.all, "list"] as const,
  list: (query: ListShopsQuery) => [...shopKeys.lists(), query] as const,
  details: () => [...shopKeys.all, "detail"] as const,
  detail: (id: string) => [...shopKeys.details(), id] as const,
};

/** Marks one shop's details and every cached list out of date, so the screen shows the server's truth. */
const refreshShop = (queryClient: ReturnType<typeof useQueryClient>, id: string) => {
  void queryClient.invalidateQueries({ queryKey: shopKeys.detail(id) });
  void queryClient.invalidateQueries({ queryKey: shopKeys.lists() });
};

/* ---------------------------------- Read ---------------------------------- */

/**
 * Shop data is fresh for only a few seconds and is checked again when the tab regains focus, so a block, delete or
 * edit made by another admin shows up quickly instead of lingering on screen.
 */
const SHOP_STALE_MS = 10_000;

/**
 * One page of shops for the current search, filter, sort and page.
 * - Each distinct set of params is cached on its own, so going back to a page is instant.
 * - While a new page loads, the previous one stays on screen (`isPlaceholderData` is true),
 *   so the table does not flash empty.
 * - Errors are not toasted: the page shows its own message with a Retry button.
 */
export function useShops(params: ShopListParams) {
  const query = toListShopsQuery(params);

  return useQuery({
    queryKey: shopKeys.list(query),
    queryFn: ({ signal }) => listShops(query, signal),
    placeholderData: keepPreviousData,
    staleTime: SHOP_STALE_MS,
    refetchOnWindowFocus: true,
    meta: { silent: true },
  });
}

/**
 * One shop for the details page.
 * - An id that cannot exist is never sent to the server.
 * - If the shop is already in a cached list, the page opens with it right away
 *   (`isPlaceholderData` is true until the fresh copy arrives), so there is no empty flash.
 * - 404 and other 4xx answers are not retried. Errors are not toasted: the page shows its own.
 */
export function useShop(id: string) {
  const queryClient = useQueryClient();

  return useQuery<ShopResponse, Error>({
    queryKey: shopKeys.detail(id),
    queryFn: ({ signal }) => getShop(id, signal),
    enabled: isValidShopIdentifier(id),
    staleTime: SHOP_STALE_MS,
    refetchOnWindowFocus: true,
    meta: { silent: true },
    placeholderData: () =>
      findShopInLists(queryClient.getQueriesData<PaginatedShopResponse>({ queryKey: shopKeys.lists() }), id),
  });
}

/**
 * The three numbers on the dashboard: all, active and blocked shops. Each one asks the shop list for a single row
 * and reads the total from its pagination, so no new backend endpoint is needed. They sit under the list keys,
 * so creating, editing, blocking or deleting a shop refreshes them together with the lists.
 */
export type ShopCountKey = "total" | "active" | "blocked";
const COUNT_FILTERS: Record<ShopCountKey, ListShopsQuery["isActive"]> = { total: "all", active: "true", blocked: "false" };

export function useShopCount(key: ShopCountKey) {
  return useQuery({
    queryKey: [...shopKeys.lists(), "count", key] as const,
    queryFn: ({ signal }) =>
      listShops({ page: 1, limit: 1, sortBy: "createdAt", sortOrder: "desc", isActive: COUNT_FILTERS[key] }, signal),
    select: (response: PaginatedShopResponse) => response.pagination.total,
    staleTime: SHOP_STALE_MS,
    refetchOnWindowFocus: true,
    meta: { silent: true },
  });
}

/* --------------------------------- Create --------------------------------- */

/**
 * Registers a shop. On success every cached shop list is marked out of date, so the lists on
 * screen refresh by themselves. The form shows its own messages, so errors are not toasted here.
 */
export function useCreateShop() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateShopInput) => createShop(input),
    meta: { silent: true },
    onSuccess: () => {
      // Not awaited: the form should close right away while the lists refresh in the background.
      void queryClient.invalidateQueries({ queryKey: shopKeys.lists() });
    },
  });
}

/* --------------------------------- Update --------------------------------- */

/**
 * Saves changes to one shop. On success the shop's details are replaced with the server's answer
 * and every cached list is marked out of date, so everything on screen shows the new values.
 * If the shop turned out not to exist any more, the cached copies are refreshed so they disappear.
 * The form shows its own messages, so errors are not toasted here.
 */
export function useUpdateShop(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateShopInput) => updateShop(id, input),
    meta: { silent: true },
    onSuccess: (response) => {
      queryClient.setQueryData(shopKeys.detail(id), response);
      // Not awaited: the form should close right away while the lists refresh in the background.
      void queryClient.invalidateQueries({ queryKey: shopKeys.lists() });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "SHOP_NOT_FOUND") refreshShop(queryClient, id);
    },
  });
}

/* ------------------------- Block / unblock (status) ------------------------ */

const STALE_STATUS_CODES = new Set(["SHOP_NOT_FOUND", "SHOP_ALREADY_ACTIVE", "SHOP_ALREADY_BLOCKED", "SHOP_STATE_CHANGED"]);

/**
 * Blocks or unblocks one shop. On success the shop's details are replaced with the server's answer and every
 * cached list is marked out of date. If the server says the shop is not in the state we thought (or is gone),
 * the cached copies are refreshed so the screen shows the truth. The dialog shows its own messages.
 */
export function useSetShopStatus(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: SetShopStatusInput) => setShopStatus(id, input),
    meta: { silent: true },
    onSuccess: (response) => {
      queryClient.setQueryData(shopKeys.detail(id), response);
      void queryClient.invalidateQueries({ queryKey: shopKeys.lists() });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code && STALE_STATUS_CODES.has(error.code)) refreshShop(queryClient, id);
    },
  });
}

/* --------------------------------- Delete --------------------------------- */

/**
 * Deletes one shop. On success the cached lists are marked out of date, and the shop's cached details are marked
 * out of date without refetching (a refetch would only answer 404 while the screen is leaving the page), so
 * opening that address again asks the server. If the shop was already gone, the cached copies are refreshed.
 * The dialog shows its own messages.
 */
export function useDeleteShop(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: DeleteShopInput) => deleteShop(id, input),
    meta: { silent: true },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: shopKeys.detail(id), refetchType: "none" });
      void queryClient.invalidateQueries({ queryKey: shopKeys.lists() });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "SHOP_NOT_FOUND") refreshShop(queryClient, id);
    },
  });
}
