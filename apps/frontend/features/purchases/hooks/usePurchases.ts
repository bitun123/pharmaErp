"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import type {
  ApprovePurchaseInvoiceInput,
  ListPurchaseInvoicesQuery,
  UpdatePurchaseInvoiceItemInput,
} from "@repo/contracts";
import { inventoryKeys } from "@/features/inventory/hooks/useInventory";
import {
  approvePurchaseInvoice,
  getPurchaseInvoice,
  listPurchaseInvoices,
  rejectPurchaseInvoice,
  retryBillOcr,
  scanBill,
  updatePurchaseInvoiceItem,
} from "../api/purchases.api";

export const purchaseKeys = {
  all: ["purchases"] as const,
  list: (query: Partial<ListPurchaseInvoicesQuery>) => ["purchases", "list", query] as const,
  detail: (id: string) => ["purchases", "detail", id] as const,
};

export function usePurchaseInvoices(
  query: Partial<ListPurchaseInvoicesQuery> = {},
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: purchaseKeys.list(query),
    queryFn: ({ signal }) => listPurchaseInvoices(query, signal),
    enabled: options?.enabled ?? true,
    staleTime: 15_000,
    retry: false,
  });
}

export function usePurchaseInvoice(id: string) {
  return useQuery({
    queryKey: purchaseKeys.detail(id),
    queryFn: ({ signal }) => getPurchaseInvoice(id, signal),
    enabled: Boolean(id),
    retry: false,
    refetchInterval: (query) => {
      const status = query.state.data?.data?.status;
      return status === "PROCESSING" || status === "UPLOADING" ? 2500 : false;
    },
  });
}

export function useScanBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { file: File; vendorId?: string; note?: string }) => scanBill(payload),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Bill uploaded and queued for OCR." });
      void qc.invalidateQueries({ queryKey: purchaseKeys.all });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to upload bill." }),
  });
}

export function useUpdatePurchaseItem(invoiceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, input }: { itemId: string; input: UpdatePurchaseInvoiceItemInput }) =>
      updatePurchaseInvoiceItem(invoiceId, itemId, input),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Draft item saved." });
      void qc.invalidateQueries({ queryKey: purchaseKeys.detail(invoiceId) });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to save draft item." }),
  });
}

export function useApprovePurchaseInvoice(invoiceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      input: Omit<ApprovePurchaseInvoiceInput, "items" | "note" | "totalAmount"> & {
        note?: string;
        totalAmount?: number;
        items: Array<
          Pick<
            ApprovePurchaseInvoiceInput["items"][number],
            "name" | "batchNumber" | "quantity" | "boxes" | "unitsPerPack" | "purchasePrice" | "mrp" | "expiryDate" | "freeQty" | "saveAlias"
          > &
            Partial<ApprovePurchaseInvoiceInput["items"][number]>
        >;
      },
    ) => approvePurchaseInvoice(invoiceId, input as ApprovePurchaseInvoiceInput),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Invoice approved and stock updated." });
      void qc.invalidateQueries({ queryKey: purchaseKeys.all });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allStock });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to approve invoice." }),
  });
}

export function useRejectPurchaseInvoice(invoiceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reason?: string) => rejectPurchaseInvoice(invoiceId, reason),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Invoice rejected." });
      void qc.invalidateQueries({ queryKey: purchaseKeys.all });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to reject invoice." }),
  });
}

export function useRetryBillOcr(invoiceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => retryBillOcr(invoiceId),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "OCR extraction re-queued." });
      void qc.invalidateQueries({ queryKey: purchaseKeys.detail(invoiceId) });
      void qc.invalidateQueries({ queryKey: purchaseKeys.all });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to retry OCR." }),
  });
}
