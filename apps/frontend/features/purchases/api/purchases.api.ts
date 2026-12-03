import { api } from "@/lib/client";
import type {
  ApprovePurchaseInvoiceInput,
  ListPurchaseInvoicesQuery,
  PaginatedPurchaseInvoiceResponse,
  PurchaseInvoice,
  PurchaseInvoiceItem,
  UpdatePurchaseInvoiceItemInput,
} from "@repo/contracts";

const PURCHASES = "/api/purchase-invoices";

export type PurchaseInvoiceResponse = {
  success: boolean;
  message?: string;
  data: PurchaseInvoice;
};

export type ApprovePurchaseResponse = {
  success: boolean;
  message: string;
  medicineSummary: {
    matched: Array<{ id: string; name: string }>;
    created: Array<{ id: string; name: string }>;
  };
  data: PurchaseInvoice;
};

export function listPurchaseInvoices(query: Partial<ListPurchaseInvoicesQuery> = {}, signal?: AbortSignal) {
  const params: Record<string, string> = {};
  if (query.page) params.page = String(query.page);
  if (query.limit) params.limit = String(query.limit);
  if (query.search?.trim()) params.search = query.search.trim();
  if (query.vendorId) params.vendorId = query.vendorId;
  if (query.status && query.status !== "all") params.status = query.status;
  if (query.sortBy) params.sortBy = query.sortBy;
  if (query.sortOrder) params.sortOrder = query.sortOrder;
  return api.get<PaginatedPurchaseInvoiceResponse>(PURCHASES, { params, signal });
}

export function getPurchaseInvoice(id: string, signal?: AbortSignal) {
  return api.get<PurchaseInvoiceResponse>(`${PURCHASES}/${encodeURIComponent(id)}`, { signal });
}

export function scanBill(payload: { file: File; vendorId?: string; note?: string }) {
  const fd = new FormData();
  fd.append("image", payload.file);
  if (payload.vendorId) fd.append("vendorId", payload.vendorId);
  if (payload.note) fd.append("note", payload.note);
  return api.upload<PurchaseInvoiceResponse>(`${PURCHASES}/scan`, fd);
}

export function updatePurchaseInvoiceItem(
  invoiceId: string,
  itemId: string,
  input: UpdatePurchaseInvoiceItemInput,
) {
  return api.patch<{ success: boolean; message?: string; data: PurchaseInvoiceItem }>(
    `${PURCHASES}/${encodeURIComponent(invoiceId)}/items/${encodeURIComponent(itemId)}`,
    input,
  );
}

export function approvePurchaseInvoice(id: string, input: ApprovePurchaseInvoiceInput) {
  return api.patch<ApprovePurchaseResponse>(`${PURCHASES}/${encodeURIComponent(id)}/approve`, input);
}

export function rejectPurchaseInvoice(id: string, reason?: string) {
  return api.patch<PurchaseInvoiceResponse>(`${PURCHASES}/${encodeURIComponent(id)}/reject`, { reason });
}

export function retryBillOcr(id: string) {
  return api.post<PurchaseInvoiceResponse>(`${PURCHASES}/${encodeURIComponent(id)}/retry-ocr`, {});
}
