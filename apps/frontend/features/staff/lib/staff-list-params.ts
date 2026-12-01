import { z } from "zod";
import { listStaffQuerySchema, type ListStaffQuery } from "@repo/contracts";
import { PAGE_SIZE, SEARCH_MAX_LENGTH, clampPage } from "@/features/shops/lib/shop-list-params";

/**
 * The staff list's filters, search, sort and page. They live in the URL (so refresh, the back
 * button and shared links all work). Plain functions with no React, so the rules can be tested on their own.
 * Page size, search length and the page clamp are shared with the shop list.
 */
export { PAGE_SIZE, SEARCH_MAX_LENGTH, clampPage };
const MAX_PAGE = 100_000;

export const STATUS_OPTIONS = [
  { value: "all", label: "All staff", isActive: "all" },
  { value: "active", label: "Active", isActive: "true" },
  { value: "blocked", label: "Blocked", isActive: "false" },
] as const;

export const SORT_OPTIONS = [
  { value: "newest", label: "Newest first", sortBy: "createdAt", sortOrder: "desc" },
  { value: "oldest", label: "Oldest first", sortBy: "createdAt", sortOrder: "asc" },
  { value: "name-asc", label: "Name A to Z", sortBy: "name", sortOrder: "asc" },
  { value: "name-desc", label: "Name Z to A", sortBy: "name", sortOrder: "desc" },
  { value: "email", label: "Email A to Z", sortBy: "email", sortOrder: "asc" },
] as const;

export type StaffStatusFilter = (typeof STATUS_OPTIONS)[number]["value"];
export type StaffSort = (typeof SORT_OPTIONS)[number]["value"];

export type StaffListParams = {
  search: string;
  status: StaffStatusFilter;
  sort: StaffSort;
  page: number;
};

export const STAFF_LIST_DEFAULTS: StaffListParams = { search: "", status: "all", sort: "newest", page: 1 };

// Every field falls back to its default on bad input, so a hand-edited URL can never break the page.
const urlSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX_LENGTH).catch(""),
  status: z.enum(STATUS_OPTIONS.map((o) => o.value) as [StaffStatusFilter, ...StaffStatusFilter[]]).catch("all"),
  sort: z.enum(SORT_OPTIONS.map((o) => o.value) as [StaffSort, ...StaffSort[]]).catch("newest"),
  page: z.coerce.number().int().positive().max(MAX_PAGE).catch(1),
});

type SearchParamsLike = { get(name: string): string | null };

/** URL -> params. Missing, repeated or invalid values become the defaults. */
export function parseStaffListParams(searchParams: SearchParamsLike): StaffListParams {
  const parsed = urlSchema.parse({
    q: searchParams.get("q") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    sort: searchParams.get("sort") ?? undefined,
    page: searchParams.get("page") ?? undefined,
  });
  return { search: parsed.q, status: parsed.status, sort: parsed.sort, page: parsed.page };
}

/** params -> "?q=..." (only values that differ from the defaults), or "" when nothing is set. */
export function buildStaffListSearch(params: StaffListParams): string {
  const out = new URLSearchParams();
  const search = params.search.trim();
  if (search) out.set("q", search);
  if (params.status !== STAFF_LIST_DEFAULTS.status) out.set("status", params.status);
  if (params.sort !== STAFF_LIST_DEFAULTS.sort) out.set("sort", params.sort);
  if (params.page > 1) out.set("page", String(params.page));
  const text = out.toString();
  return text ? `?${text}` : "";
}

/** params -> the backend's query, validated with the shared contract schema. */
export function toListStaffQuery(params: StaffListParams): ListStaffQuery {
  const status = STATUS_OPTIONS.find((o) => o.value === params.status) ?? STATUS_OPTIONS[0];
  const sort = SORT_OPTIONS.find((o) => o.value === params.sort) ?? SORT_OPTIONS[0];
  const search = params.search.trim();

  return listStaffQuerySchema.parse({
    page: params.page,
    limit: PAGE_SIZE,
    ...(search ? { search } : {}),
    isActive: status.isActive,
    sortBy: sort.sortBy,
    sortOrder: sort.sortOrder,
  });
}

/** True when any filter or search is active (used to tell "no staff yet" from "nothing matches"). */
export function hasActiveFilters(params: StaffListParams): boolean {
  return params.search.trim() !== "" || params.status !== STAFF_LIST_DEFAULTS.status;
}
