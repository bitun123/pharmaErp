import { z } from "zod";
import { MEDICINE_CATEGORIES, type ListMedicinesQuery } from "@repo/contracts";
import { SEARCH_MAX_LENGTH, clampPage } from "@/features/shops/lib/shop-list-params";

/**
 * The medicine list's search, category and page. They live in the URL. Plain functions with no React.
 * Search length and the page clamp are shared with the other lists.
 */
export { SEARCH_MAX_LENGTH, clampPage };
export const MEDICINE_PAGE_SIZE = 20;
const MAX_PAGE = 100_000;

export type MedicineCategoryFilter = "all" | (typeof MEDICINE_CATEGORIES)[number];
export type MedicineListParams = { search: string; category: MedicineCategoryFilter; page: number };

export const MEDICINE_LIST_DEFAULTS: MedicineListParams = { search: "", category: "all", page: 1 };

const CATEGORY_VALUES = ["all", ...MEDICINE_CATEGORIES] as [MedicineCategoryFilter, ...MedicineCategoryFilter[]];

// Every field falls back to its default on bad input, so a hand-edited URL can never break the page.
const urlSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX_LENGTH).catch(""),
  category: z.enum(CATEGORY_VALUES).catch("all"),
  page: z.coerce.number().int().positive().max(MAX_PAGE).catch(1),
});

type SearchParamsLike = { get(name: string): string | null };

/** URL -> params. Missing, repeated or invalid values become the defaults. */
export function parseMedicineListParams(searchParams: SearchParamsLike): MedicineListParams {
  const parsed = urlSchema.parse({
    q: searchParams.get("q") ?? undefined,
    category: searchParams.get("category") ?? undefined,
    page: searchParams.get("page") ?? undefined,
  });
  return { search: parsed.q, category: parsed.category, page: parsed.page };
}

/** params -> "?q=..." (only values that differ from the defaults), or "" when nothing is set. */
export function buildMedicineListSearch(params: MedicineListParams): string {
  const out = new URLSearchParams();
  const search = params.search.trim();
  if (search) out.set("q", search);
  if (params.category !== MEDICINE_LIST_DEFAULTS.category) out.set("category", params.category);
  if (params.page > 1) out.set("page", String(params.page));
  const text = out.toString();
  return text ? `?${text}` : "";
}

/** params -> the backend's query. */
export function toListMedicinesQuery(params: MedicineListParams): Partial<ListMedicinesQuery> {
  const search = params.search.trim();
  return { page: params.page, limit: MEDICINE_PAGE_SIZE, ...(search ? { search } : {}), category: params.category };
}

/** True when a search or filter is on (tells "no medicines yet" from "nothing matches"). */
export function hasActiveFilters(params: MedicineListParams): boolean {
  return params.search.trim() !== "" || params.category !== MEDICINE_LIST_DEFAULTS.category;
}
