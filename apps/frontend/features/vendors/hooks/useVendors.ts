"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import type { CreateVendorInput, ListVendorsQuery, UpdateVendorInput } from "@repo/contracts";
import { createVendor, listVendors, updateVendor } from "../api/vendors.api";

export const vendorKeys = {
  all: ["vendors"] as const,
  list: (query: Partial<ListVendorsQuery>) => ["vendors", "list", query] as const,
};

export function useVendors(query: Partial<ListVendorsQuery> = {}) {
  return useQuery({
    queryKey: vendorKeys.list(query),
    queryFn: ({ signal }) => listVendors(query, signal),
    staleTime: 30_000,
    retry: false,
  });
}

export function useCreateVendor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateVendorInput) => createVendor(input),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Vendor created." });
      void qc.invalidateQueries({ queryKey: vendorKeys.all });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to create vendor." }),
  });
}

export function useUpdateVendor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<UpdateVendorInput> }) =>
      updateVendor(id, input as UpdateVendorInput),
    onSuccess: (res) => {
      toast.add({ type: "success", title: res.message || "Vendor updated." });
      void qc.invalidateQueries({ queryKey: vendorKeys.all });
    },
    onError: (err: Error) => toast.add({ type: "error", title: err.message || "Failed to update vendor." }),
  });
}
