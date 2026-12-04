import { z } from "zod";
import type { ListPurchaseInvoicesQuery } from "@repo/contracts";
import { SEARCH_MAX_LENGTH, clampPage } from "@/features/shops/lib/shop-list-params";

/**
 * The purchase list's search, status filter and page. They live in the URL. Plain functions with no React.
 * Search length and the page clamp are shared with the shop and staff lists.
 */
export { SEARCH_MAX_LENGTH, clampPage };
export const PURCHASE_PAGE_SIZE = 15;
const MAX_PAGE = 100_000;

export const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "PROCESSING", label: "Reading the bill" },
  { value: "DRAFT", label: "Ready for review" },
  { value: "APPROVED", label: "Approved" },
  { value: "FAILED", label: "Could not be read" },
  { value: "REJECTED", label: "Rejected" },
] as const;

export type PurchaseStatusFilter = (typeof STATUS_OPTIONS)[number]["value"];
export type PurchaseListParams = { search: string; status: PurchaseStatusFilter; page: number };

export const PURCHASE_LIST_DEFAULTS: PurchaseListParams = { search: "", status: "all", page: 1 };

// Every field falls back to its default on bad input, so a hand-edited URL can never break the page.
const urlSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX_LENGTH).catch(""),
  status: z.enum(STATUS_OPTIONS.map((o) => o.value) as [PurchaseStatusFilter, ...PurchaseStatusFilter[]]).catch("all"),
  page: z.coerce.number().int().positive().max(MAX_PAGE).catch(1),
});

type SearchParamsLike = { get(name: string): string | null };

/** URL -> params. Missing, repeated or invalid values become the defaults. */
export function parsePurchaseListParams(searchParams: SearchParamsLike): PurchaseListParams {
  const parsed = urlSchema.parse({
    q: searchParams.get("q") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    page: searchParams.get("page") ?? undefined,
  });
  return { search: parsed.q, status: parsed.status, page: parsed.page };
}

/** params -> "?q=..." (only values that differ from the defaults), or "" when nothing is set. */
export function buildPurchaseListSearch(params: PurchaseListParams): string {
  const out = new URLSearchParams();
  const search = params.search.trim();
  if (search) out.set("q", search);
  if (params.status !== PURCHASE_LIST_DEFAULTS.status) out.set("status", params.status);
  if (params.page > 1) out.set("page", String(params.page));
  const text = out.toString();
  return text ? `?${text}` : "";
}

/** params -> the backend's query. */
export function toListPurchasesQuery(params: PurchaseListParams): Partial<ListPurchaseInvoicesQuery> {
  const search = params.search.trim();
  return { page: params.page, limit: PURCHASE_PAGE_SIZE, ...(search ? { search } : {}), status: params.status };
}

/** True when a search or filter is on (tells "no invoices yet" from "nothing matches"). */
export function hasActiveFilters(params: PurchaseListParams): boolean {
  return params.search.trim() !== "" || params.status !== PURCHASE_LIST_DEFAULTS.status;
}
