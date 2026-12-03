import type { z } from "zod";
import type {
  MEDICINE_CATEGORIES,
  createMedicineSchema,
  updateMedicineSchema,
  deleteMedicineSchema,
  listMedicinesQuerySchema,
  upsertMedicineLocationSchema,
  listStockQuerySchema,
  manualStockUpdateSchema,
  bulkStockUpdateSchema,
} from "../zod/inventory.zod";
import type { PaginationMeta } from "./shop.types";

export type MedicineCategory = (typeof MEDICINE_CATEGORIES)[number];
export type CreateMedicineInput = z.infer<typeof createMedicineSchema>;
export type UpdateMedicineInput = z.infer<typeof updateMedicineSchema>;
export type DeleteMedicineInput = z.infer<typeof deleteMedicineSchema>;
export type ListMedicinesQuery = z.infer<typeof listMedicinesQuerySchema>;
export type UpsertMedicineLocationInput = z.infer<typeof upsertMedicineLocationSchema>;
export type ListStockQuery = z.infer<typeof listStockQuerySchema>;
export type ManualStockUpdateInput = z.infer<typeof manualStockUpdateSchema>;
export type BulkStockUpdateInput = z.infer<typeof bulkStockUpdateSchema>;

export interface MedicineLocation {
  id: string;
  ShopId: string;
  medicineId: string;
  rack: string | null;
  shelf: string | null;
  binOrBox: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

/** A medicine in the signed-in user's shop catalog. */
export interface Medicine {
  id: string;
  ShopId: string;
  name: string;
  strength: string | null;
  brandName: string | null;
  genericName: string | null;
  manufacturer: string | null;
  category: MedicineCategory;
  packSize: number;
  baseUnit: string;
  allowLoose: boolean;
  gstRate: number | string | null;
  mrp: number | string | null;
  barcode: string | null;
  isActive: boolean;
  location?: MedicineLocation | null;
  totalStock?: number;
  batchCount?: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface MedicineResponse {
  success: boolean;
  message?: string;
  data: Medicine;
}

export interface PaginatedMedicineResponse {
  success: boolean;
  data: Medicine[];
  pagination: PaginationMeta;
}
