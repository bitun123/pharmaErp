import type { z } from "zod";
import type {
  createStaffSchema,
  updateStaffSchema,
  setStaffStatusSchema,
  removeStaffSchema,
  listStaffQuerySchema,
} from "../zod/staff.zod";
import type { PaginationMeta } from "./shop.types";

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export type SetStaffStatusInput = z.infer<typeof setStaffStatusSchema>;
export type RemoveStaffInput = z.infer<typeof removeStaffSchema>;
export type ListStaffQuery = z.infer<typeof listStaffQuerySchema>;

/** A staff member of the signed-in admin's shop. `id` is the membership id. */
export interface Staff {
  id: string;
  userId: string;
  name: string;
  email: string;
  phoneNumber: string | null;
  title: string | null;
  /** Permission keys the staff member holds. */
  permissions: string[];
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface StaffResponse {
  success: boolean;
  message?: string;
  data: Staff;
}

export interface PaginatedStaffResponse {
  success: boolean;
  data: Staff[];
  pagination: PaginationMeta;
}
