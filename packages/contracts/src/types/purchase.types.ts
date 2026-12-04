import type { z } from "zod";
import type {
  createVendorSchema,
  updateVendorSchema,
  listVendorsQuerySchema,
  scanBillSchema,
  listPurchaseInvoicesQuerySchema,
  approvePurchaseItemSchema,
  approvePurchaseInvoiceSchema,
  rejectPurchaseInvoiceSchema,
  updatePurchaseInvoiceItemSchema,
} from "../zod/purchase.zod";
import type { PaginationMeta } from "./shop.types";

export type CreateVendorInput = z.infer<typeof createVendorSchema>;
export type UpdateVendorInput = z.infer<typeof updateVendorSchema>;
export type ListVendorsQuery = z.infer<typeof listVendorsQuerySchema>;

export type ScanBillInput = z.infer<typeof scanBillSchema>;
export type ListPurchaseInvoicesQuery = z.infer<typeof listPurchaseInvoicesQuerySchema>;
export type ApprovePurchaseItemInput = z.infer<typeof approvePurchaseItemSchema>;
export type ApprovePurchaseInvoiceInput = z.infer<typeof approvePurchaseInvoiceSchema>;
export type RejectPurchaseInvoiceInput = z.infer<typeof rejectPurchaseInvoiceSchema>;
export type UpdatePurchaseInvoiceItemInput = z.infer<typeof updatePurchaseInvoiceItemSchema>;

export interface Vendor {
  id: string;
  ShopId: string;
  name: string;
  gstin: string | null;
  phone: string | null;
  address: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface PaginatedVendorResponse {
  success: boolean;
  data: Vendor[];
  pagination: PaginationMeta;
}

export interface PurchaseInvoiceItem {
  id: string;
  invoiceId: string;
  medicineId: string | null;
  name: string;
  batchNumber: string;
  normalizedBatch: string;
  quantity: number;
  boxes: number;
  unitsPerPack: number;
  matchConfidence: number;
  status: "NEEDS_REVIEW" | "MATCHED" | "NOT_MEDICINE";
  purchasePrice: number;
  mrp: number;
  expiryDate: Date | string | null;
  expiryRaw: string | null;
  freeQty: number;
  totalAmount: number;
  /** Why a human must check this row. Empty or missing = nothing to check. */
  reviewFlags?: string[];
}

export interface PurchaseInvoice {
  id: string;
  ShopId: string;
  vendorId: string | null;
  invoiceNumber: string | null;
  invoiceDate: Date | string | null;
  totalAmount: number;
  source: "SCANNED_BILL" | "MANUAL_ENTRY" | "BULK_CSV" | "MANUAL_STOCK";
  status: "UPLOADING" | "PROCESSING" | "DRAFT" | "APPROVED" | "REJECTED" | "FAILED";
  billImageUrl: string | null;
  billFileName: string | null;
  note: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  vendor?: {
    id: string;
    name: string;
    gstin: string | null;
    phone: string | null;
    address: string | null;
  } | null;
  items?: PurchaseInvoiceItem[];
}

export interface PaginatedPurchaseInvoiceResponse {
  success: boolean;
  data: PurchaseInvoice[];
  pagination: PaginationMeta;
}
