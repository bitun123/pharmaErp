import { api } from "@/lib/client";
import type {
  CreateMedicineInput,
  DeleteMedicineInput,
  ListMedicinesQuery,
  ListStockQuery,
  ManualStockUpdateInput,
  Medicine,
  MedicineLocation,
  MedicineResponse,
  PaginatedMedicineResponse,
  PaginationMeta,
  UpdateMedicineInput,
  UpsertMedicineLocationInput,
} from "@repo/contracts";

const MEDICINES = "/api/medicines";
const STOCK = "/api/inventory/stock";

export interface StockBatchItem {
  id: string;
  ShopId: string;
  medicineId: string;
  batchNumber: string | null;
  normalizedBatch: string | null;
  quantity: number;
  unitsPerPack: number;
  openedQty: number;
  purchasePrice: number;
  mrp: number;
  vendorId: string | null;
  purchaseDate: string | null;
  expiryDate: string;
  expiryStatus: "EXPIRED" | "EXPIRING_SOON" | "HEALTHY";
  isLowStock: boolean;
  medicine: {
    id: string;
    name: string;
    strength: string | null;
    category: string;
    packSize: number;
    baseUnit: string;
    allowLoose: boolean;
    location: MedicineLocation | null;
  };
  vendor: { id: string; name: string } | null;
}

export interface PaginatedStockResponse {
  success: boolean;
  data: StockBatchItem[];
  pagination: PaginationMeta;
}

export interface BulkStockResponse {
  success: boolean;
  message: string;
  summary: { totalRows: number; updatedCount: number; failedCount: number };
  updated: Array<{ row: number; medicineId: string; medicineName: string; batchNumber: string; quantity: number }>;
  errors: Array<{ row: number; medicineName?: string; batchNumber?: string; error: string }>;
}

export function listMedicines(query: Partial<ListMedicinesQuery> = {}, signal?: AbortSignal) {
  const params: Record<string, string> = {};
  if (query.page) params.page = String(query.page);
  if (query.limit) params.limit = String(query.limit);
  if (query.search?.trim()) params.search = query.search.trim();
  if (query.category && query.category !== "all") params.category = query.category;
  if (query.isActive && query.isActive !== "all") params.isActive = query.isActive;
  if (query.sortBy) params.sortBy = query.sortBy;
  if (query.sortOrder) params.sortOrder = query.sortOrder;
  return api.get<PaginatedMedicineResponse>(MEDICINES, { params, signal });
}

export function getMedicine(id: string, signal?: AbortSignal) {
  return api.get<MedicineResponse & { data: Medicine & { stocks?: StockBatchItem[] } }>(
    `${MEDICINES}/${encodeURIComponent(id)}`,
    { signal },
  );
}

export function createMedicine(input: CreateMedicineInput) {
  return api.post<MedicineResponse>(MEDICINES, input);
}

export function updateMedicine(id: string, input: UpdateMedicineInput) {
  return api.patch<MedicineResponse>(`${MEDICINES}/${encodeURIComponent(id)}`, input);
}

export function upsertMedicineLocation(id: string, input: UpsertMedicineLocationInput) {
  return api.put<{ success: boolean; message?: string; data: MedicineLocation }>(
    `${MEDICINES}/${encodeURIComponent(id)}/location`,
    input,
  );
}

export function deleteMedicine(id: string, input: DeleteMedicineInput) {
  return api.delete<{ success: boolean; message?: string }>(`${MEDICINES}/${encodeURIComponent(id)}`, input);
}

export function listStock(query: Partial<ListStockQuery> = {}, signal?: AbortSignal) {
  const params: Record<string, string> = {};
  if (query.page) params.page = String(query.page);
  if (query.limit) params.limit = String(query.limit);
  if (query.search?.trim()) params.search = query.search.trim();
  if (query.medicineId) params.medicineId = query.medicineId;
  if (query.expiryStatus && query.expiryStatus !== "all") params.expiryStatus = query.expiryStatus;
  if (query.lowStock && query.lowStock !== "all") params.lowStock = query.lowStock;
  if (query.sortBy) params.sortBy = query.sortBy;
  if (query.sortOrder) params.sortOrder = query.sortOrder;
  return api.get<PaginatedStockResponse>(STOCK, { params, signal });
}

export function manualStockUpdate(input: ManualStockUpdateInput) {
  return api.post<{ success: boolean; message?: string; data: StockBatchItem }>(`${STOCK}/manual`, input);
}

export function bulkStockUpdate(payload: { file?: File; csv?: string; mode?: "SET" | "ADJUST" }) {
  if (payload.file) {
    const fd = new FormData();
    fd.append("file", payload.file);
    if (payload.mode) fd.append("mode", payload.mode);
    return api.upload<BulkStockResponse>(`${STOCK}/bulk`, fd);
  }
  return api.post<BulkStockResponse>(`${STOCK}/bulk`, {
    mode: payload.mode ?? "SET",
    csv: payload.csv,
  });
}
