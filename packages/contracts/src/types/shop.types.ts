import type { z } from "zod";
import type {
  createShopSchema,
  updateShopSchema,
  updateMyShopSchema,
  listShopsQuerySchema,
  setAdminPasswordSchema,
  deleteShopSchema,
  setShopStatusSchema,
} from "../zod/shop.zod";

/**
 * Type inferred from `createShopSchema`.
 */
export type CreateShopInput = z.infer<typeof createShopSchema>;

/**
 * Type inferred from `updateShopSchema`.
 */
export type UpdateShopInput = z.infer<typeof updateShopSchema>;

/**
 * Type inferred from `updateMyShopSchema`.
 */
export type UpdateMyShopInput = z.infer<typeof updateMyShopSchema>;

/**
 * Type inferred from `listShopsQuerySchema`.
 */
export type ListShopsQuery = z.infer<typeof listShopsQuerySchema>;

/**
 * Type inferred from `setAdminPasswordSchema`.
 */
export type SetAdminPasswordInput = z.infer<typeof setAdminPasswordSchema>;

/**
 * Type inferred from `deleteShopSchema`.
 */
export type DeleteShopInput = z.infer<typeof deleteShopSchema>;

/**
 * Type inferred from `setShopStatusSchema`.
 */
export type SetShopStatusInput = z.infer<typeof setShopStatusSchema>;

/**
 * Complete Shop representation matching Prisma database entity.
 */
export interface Shop {
  id: string;
  shopCode: string;
  name: string;
  slug: string;
  logo: string | null;
  logoFileId: string | null;
  address: string | null;
  /** Null only for soft-deleted shops, which never appear in API responses. */
  adminId: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
  admin?: {
    id?: string;
    name: string;
    email: string;
    role?: string;
    phoneNumber?: string | null;
    image?: string | null;
  };
}

/**
 * Standard Shop API response envelopes.
 */
/** Returned once when a shop is created. Contains a secret setup token, so never cache or log it. */
export interface CreatedShop extends Shop {
  adminCredentials: {
    email: string;
    hasDirectLogin: boolean;
    setupUrl: string | null;
  };
}

export interface CreateShopResponse {
  success: boolean;
  message?: string;
  data: CreatedShop;
}

export interface ShopResponse {
  success: boolean;
  message?: string;
  data: Shop;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ShopCounts {
  total: number;
  active: number;
  blocked: number;
}

export interface PaginatedShopResponse {
  success: boolean;
  data: Shop[];
  pagination: PaginationMeta;
  counts?: ShopCounts;
}

export interface ShopListResponse {
  success: boolean;
  data: Shop[];
  total?: number;
}
