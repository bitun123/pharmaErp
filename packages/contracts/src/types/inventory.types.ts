import type { z } from "zod";
import type {
  createMedicineSchema,
  updateMedicineSchema,
  deleteMedicineSchema,
  listMedicinesQuerySchema,
} from "../zod/inventory.zod";
import type { PaginationMeta } from "./shop.types";

export type CreateMedicineInput = z.infer<typeof createMedicineSchema>;
export type UpdateMedicineInput = z.infer<typeof updateMedicineSchema>;
export type DeleteMedicineInput = z.infer<typeof deleteMedicineSchema>;
export type ListMedicinesQuery = z.infer<typeof listMedicinesQuerySchema>;

/** A medicine in the signed-in user's shop catalog. */
export interface Medicine {
  id: string;
  name: string;
  strength: string | null;
  genericName: string | null;
  manufacturer: string | null;
  category: string | null;
  unit: string;
  /** Percent, 0 to 100. */
  gstRate: number;
  mrp: number | null;
  barcode: string | null;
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
