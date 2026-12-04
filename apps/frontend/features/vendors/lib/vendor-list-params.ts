import { z } from "zod";
import type { ListVendorsQuery } from "@repo/contracts";
import { SEARCH_MAX_LENGTH, clampPage } from "@/features/shops/lib/shop-list-params";

/**
 * The vendor list's search, active filter and page. They live in the URL. Plain functions with no React.
 * Search length and the page clamp are shared with the shop, staff and purchase lists.
 */
export { SEARCH_MAX_LENGTH, clampPage };
export const VENDOR_PAGE_SIZE = 20;
const MAX_PAGE = 100_000;

export const ACTIVE_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "true", label: "Active only" },
  { value: "false", label: "Inactive only" },
] as const;

export type VendorActiveFilter = (typeof ACTIVE_OPTIONS)[number]["value"];
export type VendorListParams = { search: string; active: VendorActiveFilter; page: number };

export const VENDOR_LIST_DEFAULTS: VendorListParams = { search: "", active: "all", page: 1 };

// Every field falls back to its default on bad input, so a hand-edited URL can never break the page.
const urlSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX_LENGTH).catch(""),
  active: z.enum(ACTIVE_OPTIONS.map((o) => o.value) as [VendorActiveFilter, ...VendorActiveFilter[]]).catch("all"),
  page: z.coerce.number().int().positive().max(MAX_PAGE).catch(1),
});

type SearchParamsLike = { get(name: string): string | null };

/** URL -> params. Missing, repeated or invalid values become the defaults. */
export function parseVendorListParams(searchParams: SearchParamsLike): VendorListParams {
  const parsed = urlSchema.parse({
    q: searchParams.get("q") ?? undefined,
    active: searchParams.get("active") ?? undefined,
    page: searchParams.get("page") ?? undefined,
  });
  return { search: parsed.q, active: parsed.active, page: parsed.page };
}

/** params -> "?q=..." (only values that differ from the defaults), or "" when nothing is set. */
export function buildVendorListSearch(params: VendorListParams): string {
  const out = new URLSearchParams();
  const search = params.search.trim();
  if (search) out.set("q", search);
  if (params.active !== VENDOR_LIST_DEFAULTS.active) out.set("active", params.active);
  if (params.page > 1) out.set("page", String(params.page));
  const text = out.toString();
  return text ? `?${text}` : "";
}

/** params -> the backend's query. */
export function toListVendorsQuery(params: VendorListParams): Partial<ListVendorsQuery> {
  const search = params.search.trim();
  return { page: params.page, limit: VENDOR_PAGE_SIZE, ...(search ? { search } : {}), isActive: params.active };
}

/** True when a search or filter is on (tells "no vendors yet" from "nothing matches"). */
export function hasActiveFilters(params: VendorListParams): boolean {
  return params.search.trim() !== "" || params.active !== VENDOR_LIST_DEFAULTS.active;
}
