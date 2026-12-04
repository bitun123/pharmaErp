"use client";

import { PICKER_RESULT_LIMIT, SearchPicker, type PickerQuery, type SearchPickerProps } from "@/components/common/search-picker";
import { useVendors } from "../hooks/useVendors";

/** Searches the shop's active vendors on the server (name, GSTIN or phone). */
function useVendorOptions(search: string, enabled: boolean): PickerQuery {
  const { data, isLoading, isError, refetch } = useVendors({ page: 1, limit: PICKER_RESULT_LIMIT, search, isActive: "true" }, { enabled });
  return {
    options: (data?.data ?? []).map((vendor) => ({
      value: vendor.id,
      label: vendor.name,
      description: [vendor.gstin, vendor.phone].filter(Boolean).join(" • ") || undefined,
    })),
    hasMore: Boolean(data?.pagination.hasNextPage),
    isLoading,
    isError,
    retry: () => void refetch(),
  };
}

type Props = Omit<SearchPickerProps, "useOptions" | "onValueChange" | "placeholder" | "searchPlaceholder" | "emptyText"> & {
  onValueChange: (id: string) => void;
  placeholder?: string;
};

export function VendorPicker({ onValueChange, placeholder = "Select vendor...", ...props }: Props) {
  return (
    <SearchPicker
      placeholder={placeholder}
      searchPlaceholder="Search name, GSTIN or phone..."
      emptyText="No vendors found."
      useOptions={useVendorOptions}
      onValueChange={(id) => onValueChange(id)}
      {...props}
    />
  );
}
