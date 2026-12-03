"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import type {
  CreateMedicineInput,
  DeleteMedicineInput,
  ListMedicinesQuery,
  ListStockQuery,
  ManualStockUpdateInput,
  UpdateMedicineInput,
  UpsertMedicineLocationInput,
} from "@repo/contracts";
import {
  bulkStockUpdate,
  createMedicine,
  deleteMedicine,
  listMedicines,
  listStock,
  manualStockUpdate,
  updateMedicine,
  upsertMedicineLocation,
} from "../api/inventory.api";

export const inventoryKeys = {
  allMedicines: ["medicines"] as const,
  medicines: (query: Partial<ListMedicinesQuery>) => ["medicines", "list", query] as const,
  allStock: ["stock"] as const,
  stock: (query: Partial<ListStockQuery>) => ["stock", "list", query] as const,
};

export function useMedicines(query: Partial<ListMedicinesQuery> = {}) {
  return useQuery({
    queryKey: inventoryKeys.medicines(query),
    queryFn: ({ signal }) => listMedicines(query, signal),
    staleTime: 30_000,
    retry: false,
  });
}

export function useCreateMedicine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<CreateMedicineInput> & { name: string }) =>
      createMedicine(input as CreateMedicineInput),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Medicine created." });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to create medicine." }),
  });
}

export function useUpdateMedicine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<UpdateMedicineInput> }) =>
      updateMedicine(id, input as UpdateMedicineInput),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Medicine updated." });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to update medicine." }),
  });
}

export function useUpsertMedicineLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpsertMedicineLocationInput }) =>
      upsertMedicineLocation(id, input),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Location updated." });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to update location." }),
  });
}

export function useDeleteMedicine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: DeleteMedicineInput }) => deleteMedicine(id, input),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Medicine removed." });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allStock });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to remove medicine." }),
  });
}

export function useStockList(query: Partial<ListStockQuery> = {}) {
  return useQuery({
    queryKey: inventoryKeys.stock(query),
    queryFn: ({ signal }) => listStock(query, signal),
    staleTime: 20_000,
    retry: false,
  });
}

export function useManualStockUpdate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ManualStockUpdateInput) => manualStockUpdate(input),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Stock updated." });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allStock });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to update stock." }),
  });
}

export function useBulkStockUpdate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { file?: File; csv?: string; mode?: "SET" | "ADJUST" }) => bulkStockUpdate(payload),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allStock });
      void qc.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Bulk stock update failed." }),
  });
}
