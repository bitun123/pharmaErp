import { z } from "zod";
import type { ListStockQuery } from "@repo/contracts";
import { SEARCH_MAX_LENGTH, clampPage } from "@/features/shops/lib/shop-list-params";

/**
 * The stock list's search, expiry filter, stock-level filter and page. They live in the URL.
 * Plain functions with no React. Search length and the page clamp are shared with the other lists.
 */
export { SEARCH_MAX_LENGTH, clampPage };
export const STOCK_PAGE_SIZE = 20;
const MAX_PAGE = 100_000;

export const EXPIRY_OPTIONS = [
  { value: "all", label: "All expiry statuses" },
  { value: "expired", label: "Expired" },
  { value: "expiringSoon", label: "Expiring in 5 days or less" },
  { value: "healthy", label: "Healthy" },
] as const;

export const LEVEL_OPTIONS = [
  { value: "all", label: "All stock levels" },
  { value: "true", label: "Low stock (under 10)" },
  { value: "false", label: "Normal (10 or more)" },
] as const;

export type StockExpiryFilter = (typeof EXPIRY_OPTIONS)[number]["value"];
export type StockLevelFilter = (typeof LEVEL_OPTIONS)[number]["value"];
export type StockListParams = { search: string; expiry: StockExpiryFilter; level: StockLevelFilter; page: number };

export const STOCK_LIST_DEFAULTS: StockListParams = { search: "", expiry: "all", level: "all", page: 1 };

// Every field falls back to its default on bad input, so a hand-edited URL can never break the page.
const urlSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX_LENGTH).catch(""),
  expiry: z.enum(EXPIRY_OPTIONS.map((o) => o.value) as [StockExpiryFilter, ...StockExpiryFilter[]]).catch("all"),
  level: z.enum(LEVEL_OPTIONS.map((o) => o.value) as [StockLevelFilter, ...StockLevelFilter[]]).catch("all"),
  page: z.coerce.number().int().positive().max(MAX_PAGE).catch(1),
});

type SearchParamsLike = { get(name: string): string | null };

/** URL -> params. Missing, repeated or invalid values become the defaults. */
export function parseStockListParams(searchParams: SearchParamsLike): StockListParams {
  const parsed = urlSchema.parse({
    q: searchParams.get("q") ?? undefined,
    expiry: searchParams.get("expiry") ?? undefined,
    level: searchParams.get("level") ?? undefined,
    page: searchParams.get("page") ?? undefined,
  });
  return { search: parsed.q, expiry: parsed.expiry, level: parsed.level, page: parsed.page };
}

/** params -> "?q=..." (only values that differ from the defaults), or "" when nothing is set. */
export function buildStockListSearch(params: StockListParams): string {
  const out = new URLSearchParams();
  const search = params.search.trim();
  if (search) out.set("q", search);
  if (params.expiry !== STOCK_LIST_DEFAULTS.expiry) out.set("expiry", params.expiry);
  if (params.level !== STOCK_LIST_DEFAULTS.level) out.set("level", params.level);
  if (params.page > 1) out.set("page", String(params.page));
  const text = out.toString();
  return text ? `?${text}` : "";
}

/** params -> the backend's query. */
export function toListStockQuery(params: StockListParams): Partial<ListStockQuery> {
  const search = params.search.trim();
  return {
    page: params.page,
    limit: STOCK_PAGE_SIZE,
    ...(search ? { search } : {}),
    expiryStatus: params.expiry,
    lowStock: params.level,
  };
}

/** True when a search or filter is on (tells "no stock yet" from "nothing matches"). */
export function hasActiveFilters(params: StockListParams): boolean {
  return params.search.trim() !== "" || params.expiry !== STOCK_LIST_DEFAULTS.expiry || params.level !== STOCK_LIST_DEFAULTS.level;
}
