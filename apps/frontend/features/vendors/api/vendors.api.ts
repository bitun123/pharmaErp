import { api } from "@/lib/client";
import type {
  CreateVendorInput,
  ListVendorsQuery,
  PaginatedVendorResponse,
  UpdateVendorInput,
  Vendor,
} from "@repo/contracts";

const VENDORS = "/api/vendors";

export type VendorResponse = { success: boolean; message?: string; data: Vendor };

export function toVendorParams(query: Partial<ListVendorsQuery>): Record<string, string> {
  const params: Record<string, string> = {};
  if (query.page) params.page = String(query.page);
  if (query.limit) params.limit = String(query.limit);
  if (query.search?.trim()) params.search = query.search.trim();
  if (query.isActive && query.isActive !== "all") params.isActive = query.isActive;
  return params;
}

export function listVendors(query: Partial<ListVendorsQuery> = {}, signal?: AbortSignal) {
  return api.get<PaginatedVendorResponse>(VENDORS, { params: toVendorParams(query), signal });
}

export function createVendor(input: CreateVendorInput) {
  return api.post<VendorResponse>(VENDORS, input);
}

export function updateVendor(id: string, input: UpdateVendorInput) {
  return api.patch<VendorResponse>(`${VENDORS}/${encodeURIComponent(id)}`, input);
}
