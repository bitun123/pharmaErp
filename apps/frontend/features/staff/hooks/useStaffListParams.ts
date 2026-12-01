"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  buildStaffListSearch,
  parseStaffListParams,
  type StaffListParams,
  type StaffSort,
  type StaffStatusFilter,
} from "../lib/staff-list-params";

/**
 * The staff list's state, kept in the URL. Components read `params` and call the setters.
 * Note: useSearchParams needs a <Suspense> boundary above the component that uses this hook.
 */
export function useStaffListParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const params = useMemo(() => parseStaffListParams(searchParams), [searchParams]);

  const update = useCallback(
    (patch: Partial<StaffListParams>, mode: "push" | "replace") => {
      const next = { ...params, ...patch };
      router[mode](`${pathname}${buildStaffListSearch(next)}`, { scroll: false });
    },
    [params, pathname, router],
  );

  return {
    params,
    // Typing in the search box would flood the history, so it replaces the entry instead.
    setSearch: useCallback((search: string) => update({ search, page: 1 }, "replace"), [update]),
    setStatus: useCallback((status: StaffStatusFilter) => update({ status, page: 1 }, "push"), [update]),
    setSort: useCallback((sort: StaffSort) => update({ sort, page: 1 }, "push"), [update]),
    // `replace` is for corrections (e.g. a page past the end), so Back does not bounce the user around.
    setPage: useCallback(
      (page: number, mode: "push" | "replace" = "push") => update({ page: Math.max(1, Math.floor(page)) }, mode),
      [update],
    ),
    reset: useCallback(() => router.push(pathname, { scroll: false }), [pathname, router]),
  };
}
