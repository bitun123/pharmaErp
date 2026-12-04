"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type SearchParamsLike = { get(name: string): string | null };

/**
 * A list's search, filters and page kept in the URL (refresh, Back and shared links all work).
 * Give it module-level `parse` and `build` functions so they stay the same between renders.
 * Note: useSearchParams needs a <Suspense> boundary above the component that uses this hook.
 */
export function useUrlListParams<P>(parse: (searchParams: SearchParamsLike) => P, build: (params: P) => string) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const params = useMemo(() => parse(searchParams), [parse, searchParams]);

  const update = useCallback(
    (patch: Partial<P>, mode: "push" | "replace") => {
      router[mode](`${pathname}${build({ ...params, ...patch })}`, { scroll: false });
    },
    [build, params, pathname, router],
  );
  const reset = useCallback(() => router.push(pathname, { scroll: false }), [pathname, router]);
  const hrefFor = useCallback((patch: Partial<P>) => `${pathname}${build({ ...params, ...patch })}`, [build, params, pathname]);

  return { params, update, reset, hrefFor };
}
