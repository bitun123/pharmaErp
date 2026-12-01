"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ShopResponse, UpdateMyShopInput } from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { getMyShop, updateMyShop } from "../api/my-shop.api";

/** Cache key of the admin's own shop. There is only ever one, so it has no id. */
export const myShopKeys = { shop: ["my-shop"] as const };

/**
 * The admin's own shop. It is fresh for a few seconds and checked again when the tab regains focus, so a
 * block or an edit made elsewhere shows up quickly. 4xx answers are not retried (see QueryProvider).
 * Errors are not toasted: the page shows its own message with a Retry button.
 */
export function useMyShop() {
  return useQuery<ShopResponse, Error>({
    queryKey: myShopKeys.shop,
    queryFn: ({ signal }) => getMyShop(signal),
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    meta: { silent: true },
  });
}

/**
 * Saves changes to the admin's own shop. On success the shop on screen is replaced with the server's answer.
 * The edit form shows its own messages, so errors are not toasted here.
 */
export function useUpdateMyShop() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateMyShopInput) => updateMyShop(input),
    meta: { silent: true },
    onSuccess: (response) => {
      queryClient.setQueryData(myShopKeys.shop, response);
    },
    onError: (error) => {
      // Not found, forbidden or a conflict means the shop was removed, blocked or changed meanwhile:
      // check again so the screen shows the truth. A validation error needs no refresh.
      if (error instanceof ApiError && [403, 404, 409].includes(error.status)) {
        void queryClient.invalidateQueries({ queryKey: myShopKeys.shop });
      }
    },
  });
}
